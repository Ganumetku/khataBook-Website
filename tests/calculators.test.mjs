import test from "node:test";
import assert from "node:assert/strict";
import calc from "../js/calculators.js";

test("Indian currency formatting matches Flutter app format", () => {
  assert.equal(calc.formatINR(10000000n), "₹1,00,000");
  assert.equal(calc.formatINR(5000000n), "₹50,000");
  assert.equal(calc.formatINR(746429n), "₹7,464.29");
  assert.equal(calc.formatINR(200050n), "₹2,000.50");
  assert.equal(calc.formatINR(0n), "₹0");
});

test("Monthly interest calculator matches formula", () => {
  const res = calc.calculateMonthlyInterest({
    principalPaise: calc.parsePaise("1,00,000"),
    rateMilliPercent: calc.parseMilliPercent("2"),
    months: 12,
  });
  assert.equal(res.monthlyInterestPaise, 200000n);
  assert.equal(res.totalInterestPaise, 2400000n);
  assert.equal(res.totalPayablePaise, 12400000n);
  assert.equal(res.annualEquivalentPercent, 24);
});

test("50,000 at 3% monthly for 5 months", () => {
  const res = calc.calculateMonthlyInterest({
    principalPaise: calc.parsePaise("50000"),
    rateMilliPercent: calc.parseMilliPercent("3"),
    months: 5,
  });
  assert.equal(res.monthlyInterestPaise, 150000n);
  assert.equal(res.totalInterestPaise, 750000n);
  assert.equal(res.totalPayablePaise, 5750000n);
});

test("Fixed monthly interest calculator", () => {
  const res = calc.calculateFixedInterest({
    principalPaise: calc.parsePaise("80000"),
    fixedMonthlyPaise: calc.parsePaise("1500"),
    months: 6,
  });
  assert.equal(res.monthlyInterestPaise, 150000n);
  assert.equal(res.totalInterestPaise, 900000n);
  assert.equal(res.totalPayablePaise, 8900000n);
});

test("Simple interest calculator supports years, months, and days", () => {
  const yr = calc.calculateSimpleInterest({
    principalPaise: calc.parsePaise("100000"),
    annualRateMilliPercent: calc.parseMilliPercent("12"),
    duration: 2,
    unit: "years",
  });
  assert.equal(yr.totalInterestPaise, 2400000n);

  const mo = calc.calculateSimpleInterest({
    principalPaise: calc.parsePaise("100000"),
    annualRateMilliPercent: calc.parseMilliPercent("12"),
    duration: 6,
    unit: "months",
  });
  assert.equal(mo.totalInterestPaise, 600000n);

  const dy = calc.calculateSimpleInterest({
    principalPaise: calc.parsePaise("100000"),
    annualRateMilliPercent: calc.parseMilliPercent("10"),
    duration: 73,
    unit: "days",
    daysInYear: 365,
  });
  assert.equal(dy.totalInterestPaise, 200000n);
});

test("Date-based engine matches Flutter InterestEngine test vectors", () => {
  // 1) Nothing due before first due date; running interest is 30/31 of 2000
  const beforeDue = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-01-10",
    endDate: "2026-02-09",
    dueDay: 10,
  });
  assert.equal(beforeDue.interestDuePaise, 0n);
  assert.equal(beforeDue.runningInterestPaise, 193548n);

  // 2) 3 full months = 2000 * 3
  const threeMonths = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-01-10",
    endDate: "2026-04-10",
    dueDay: 10,
  });
  assert.equal(threeMonths.interestDuePaise, 600000n);
  assert.equal(threeMonths.runningInterestPaise, 0n);

  // 3) Custom due day gives short first period (16 Apr -> 1 May is 15/30 = 1000, May -> Jun = 2000)
  const customDue = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-04-16",
    endDate: "2026-06-01",
    dueDay: 1,
  });
  assert.deepEqual(customDue.periods.map((p) => p.amountPaise), [100000n, 200000n]);

  // 4) Due day 31 clamps cleanly to short months (Feb 28, Mar 31, Apr 30)
  const clamp31 = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-01-31",
    endDate: "2026-04-30",
    dueDay: 31,
  });
  assert.deepEqual(clamp31.periods.map((p) => p.to), ["2026-02-28", "2026-03-31", "2026-04-30"]);
  assert.equal(clamp31.interestDuePaise, 600000n);

  // 5) Leap year 2024 due day 31 -> Feb 29, 2024
  const leapClamp = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2024-01-31",
    endDate: "2024-03-31",
    dueDay: 31,
  });
  assert.deepEqual(leapClamp.periods.map((p) => p.to), ["2024-02-29", "2024-03-31"]);
  assert.equal(leapClamp.interestDuePaise, 400000n);

  // 6) Fixed monthly closing partial month (10 Apr -> 25 Apr = 15/30 of 1500 = 750)
  const fixedPartial = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "fixed",
    fixedMonthlyPaise: calc.parsePaise("1500"),
    startDate: "2026-04-10",
    endDate: "2026-04-25",
    dueDay: 10,
  });
  assert.equal(fixedPartial.totalInterestPaise, 75000n);

  // 7) Invalid dates rejected (end <= start, invalid Feb 30)
  const invalid = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-05-01",
    endDate: "2026-04-01",
  });
  assert.equal(invalid.error, "invalid_dates");

  const invalidFeb = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "monthly",
    rateMilliPercent: calc.parseMilliPercent("2"),
    startDate: "2026-02-30",
    endDate: "2026-03-30",
  });
  assert.equal(invalidFeb.error, "invalid_dates");
});

test("Large principal BigInt precision and 30/360 convention", () => {
  const large = calc.calculateMonthlyInterest({
    principalPaise: calc.parsePaise("100000000"),
    rateMilliPercent: calc.parseMilliPercent("2.25"),
    months: 12,
  });
  assert.equal(large.monthlyInterestPaise, 225000000n);
  assert.equal(calc.formatINR(large.monthlyInterestPaise), "₹22,50,000");

  const c360 = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "annual",
    rateMilliPercent: calc.parseMilliPercent("12"),
    startDate: "2026-01-01",
    endDate: "2026-07-01",
    convention: "30-360",
  });
  assert.equal(c360.effectiveDays360, 180);
  assert.equal(c360.totalInterestPaise, 600000n);
});

test("Date-based annual Actual/Actual handles leap years accurately", () => {
  const res = calc.calculateDateInterest({
    principalPaise: calc.parsePaise("100000"),
    mode: "annual",
    rateMilliPercent: calc.parseMilliPercent("10"),
    startDate: "2024-01-01",
    endDate: "2025-01-01",
    convention: "actual-actual",
  });
  // Full 2024 leap year (366/366) = exact 10% = ₹10,000
  assert.equal(res.totalInterestPaise, 1000000n);
});
