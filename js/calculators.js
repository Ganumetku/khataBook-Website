(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ByajCalc = factory();
    if (typeof document !== "undefined") {
      document.addEventListener("DOMContentLoaded", function () {
        root.ByajCalc.mountAll();
      });
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_RUPEE_DIGITS = 9;
  const MAX_PERCENT_DIGITS = 3;

  function divRoundBig(a, b) {
    if (b <= 0n) return 0n;
    return (a + b / 2n) / b;
  }

  function parseScaled(raw, decimals, maxDigits, allowZero) {
    if (raw === null || raw === undefined) return null;
    const cleaned = String(raw).replace(/[,\s₹]/g, "").trim();
    if (!cleaned) return null;
    const re = new RegExp("^(\\d{1," + maxDigits + "})(?:\\.(\\d{1," + decimals + "}))?$");
    const match = re.exec(cleaned);
    if (!match) return null;
    const whole = match[1];
    const frac = (match[2] || "").padEnd(decimals, "0");
    const val = BigInt(whole + frac);
    if (!allowZero && val <= 0n) return null;
    return val;
  }

  function parsePaise(raw, allowZero) {
    return parseScaled(raw, 2, MAX_RUPEE_DIGITS, Boolean(allowZero));
  }

  function parseMilliPercent(raw, allowZero) {
    return parseScaled(raw, 3, MAX_PERCENT_DIGITS, Boolean(allowZero));
  }

  function formatINR(paiseBig) {
    const sign = paiseBig < 0n ? "-" : "";
    const abs = paiseBig < 0n ? -paiseBig : paiseBig;
    const whole = abs / 100n;
    const paise = Number(abs % 100n);
    const wholeStr = whole.toString();
    let formattedWhole;
    if (wholeStr.length <= 3) {
      formattedWhole = wholeStr;
    } else {
      const last3 = wholeStr.slice(-3);
      const rest = wholeStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
      formattedWhole = rest + "," + last3;
    }
    if (paise === 0) return sign + "₹" + formattedWhole;
    return sign + "₹" + formattedWhole + "." + String(paise).padStart(2, "0");
  }

  function formatPercent(num) {
    if (!Number.isFinite(num)) return "0%";
    const rounded = Math.round(num * 100) / 100;
    return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, "")) + "%";
  }

  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }

  function parseIsoDateUTC(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const ms = Date.UTC(y, mo - 1, d);
    const dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return { y, m: mo, d, ms };
  }

  function dateToIsoUTC(dt) {
    const y = dt.y;
    const m = String(dt.m).padStart(2, "0");
    const d = String(dt.d).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function makeDateUTC(y, m1Based, d) {
    const probe = new Date(Date.UTC(y, m1Based - 1, d));
    return {
      y: probe.getUTCFullYear(),
      m: probe.getUTCMonth() + 1,
      d: probe.getUTCDate(),
      ms: probe.getTime(),
    };
  }

  function lastDayOfMonth(y, m1Based) {
    return new Date(Date.UTC(y, m1Based, 0)).getUTCDate();
  }

  function dueIn(y, m1Based, dueDay) {
    // Normalize month overflow/underflow exactly like Dart DateTime.utc(y, m, day)
    const base = new Date(Date.UTC(y, m1Based - 1, 1));
    const ny = base.getUTCFullYear();
    const nm = base.getUTCMonth() + 1;
    const maxDay = lastDayOfMonth(ny, nm);
    return makeDateUTC(ny, nm, Math.min(dueDay, maxDay));
  }

  function dueDateOnOrBefore(dt, dueDay) {
    const thisMonth = dueIn(dt.y, dt.m, dueDay);
    return thisMonth.ms > dt.ms ? dueIn(dt.y, dt.m - 1, dueDay) : thisMonth;
  }

  function nextDueDate(dt, dueDay) {
    return dueIn(dt.y, dt.m + 1, dueDay);
  }

  function daysBetween(a, b) {
    return Math.round((b.ms - a.ms) / 86400000);
  }

  function calendarDuration(start, end) {
    let years = end.y - start.y;
    let months = end.m - start.m;
    let days = end.d - start.d;
    if (days < 0) {
      months -= 1;
      const prevMonthLast = new Date(Date.UTC(end.y, end.m - 1, 0)).getUTCDate();
      days += prevMonthLast;
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    return { years, months, days, totalDays: daysBetween(start, end) };
  }

  function calculateMonthlyInterest(opts) {
    const principalPaise = opts.principalPaise;
    const rateMilliPercent = opts.rateMilliPercent;
    const months = Number(opts.months);
    const monthlyInterestPaise = divRoundBig(principalPaise * rateMilliPercent, 100000n);
    const totalInterestPaise = monthlyInterestPaise * BigInt(months);
    const totalPayablePaise = principalPaise + totalInterestPaise;
    const annualEquivalentPercent = (Number(rateMilliPercent) * 12) / 1000;
    return {
      principalPaise,
      monthlyInterestPaise,
      totalInterestPaise,
      totalPayablePaise,
      months,
      annualEquivalentPercent,
    };
  }

  function calculateFixedInterest(opts) {
    const principalPaise = opts.principalPaise;
    const fixedMonthlyPaise = opts.fixedMonthlyPaise;
    const months = Number(opts.months);
    const monthlyInterestPaise = principalPaise > 0n ? fixedMonthlyPaise : 0n;
    const totalInterestPaise = monthlyInterestPaise * BigInt(months);
    const totalPayablePaise = principalPaise + totalInterestPaise;
    const effectiveMonthlyPercent =
      principalPaise > 0n ? (Number(fixedMonthlyPaise) / Number(principalPaise)) * 100 : 0;
    return {
      principalPaise,
      monthlyInterestPaise,
      totalInterestPaise,
      totalPayablePaise,
      months,
      effectiveMonthlyPercent,
      effectiveAnnualPercent: effectiveMonthlyPercent * 12,
    };
  }

  function calculateSimpleInterest(opts) {
    const principalPaise = opts.principalPaise;
    const annualRateMilliPercent = opts.annualRateMilliPercent;
    const duration = Number(opts.duration);
    const unit = opts.unit || "years";
    const daysInYear = Number(opts.daysInYear || 365);
    const durMilli = BigInt(Math.round(duration * 1000));
    let totalInterestPaise = 0n;
    let approxMonths = 0;

    if (unit === "years") {
      totalInterestPaise = divRoundBig(
        principalPaise * annualRateMilliPercent * durMilli,
        100000n * 1000n
      );
      approxMonths = duration * 12;
    } else if (unit === "months") {
      totalInterestPaise = divRoundBig(
        principalPaise * annualRateMilliPercent * durMilli,
        100000n * 12n * 1000n
      );
      approxMonths = duration;
    } else {
      totalInterestPaise = divRoundBig(
        principalPaise * annualRateMilliPercent * durMilli,
        100000n * BigInt(daysInYear) * 1000n
      );
      approxMonths = duration / (daysInYear / 12);
    }

    const totalPayablePaise = principalPaise + totalInterestPaise;
    const equivalentMonthlyPercent = Number(annualRateMilliPercent) / 12000;
    return {
      principalPaise,
      totalInterestPaise,
      totalPayablePaise,
      equivalentMonthlyPercent,
      approxMonths,
    };
  }

  function calculateDateInterest(opts) {
    const principalPaise = opts.principalPaise;
    const mode = opts.mode || "monthly"; // 'monthly' | 'fixed' | 'annual'
    const rateMilliPercent = opts.rateMilliPercent || 0n;
    const fixedMonthlyPaise = opts.fixedMonthlyPaise || 0n;
    const start = parseIsoDateUTC(opts.startDate);
    const end = parseIsoDateUTC(opts.endDate);
    if (!start || !end || end.ms <= start.ms) {
      return { error: "invalid_dates" };
    }
    const dueDay = Math.max(1, Math.min(31, Number(opts.dueDay || start.d)));
    const convention = opts.convention || "actual-365"; // for annual mode
    const totalDays = daysBetween(start, end);
    const cal = calendarDuration(start, end);

    if (mode === "monthly" || mode === "fixed") {
      const periods = [];
      let interestDuePaise = 0n;
      let runningInterestPaise = 0n;
      let periodStart = dueDateOnOrBefore(start, dueDay);

      while (periodStart.ms < end.ms) {
        const periodEnd = nextDueDate(periodStart, dueDay);
        const from = periodStart.ms < start.ms ? start : periodStart;
        const complete = periodEnd.ms <= end.ms;
        const to = complete ? periodEnd : end;
        const periodDays = daysBetween(periodStart, periodEnd);
        const actualDays = daysBetween(from, to);

        let amountPaise = 0n;
        if (principalPaise > 0n && actualDays > 0 && periodDays > 0) {
          if (mode === "monthly") {
            amountPaise = divRoundBig(
              principalPaise * BigInt(actualDays) * rateMilliPercent,
              100000n * BigInt(periodDays)
            );
          } else {
            amountPaise = divRoundBig(
              fixedMonthlyPaise * BigInt(actualDays),
              BigInt(periodDays)
            );
          }
        }

        if (complete) {
          interestDuePaise += amountPaise;
        } else {
          runningInterestPaise += amountPaise;
        }

        periods.push({
          from: dateToIsoUTC(from),
          to: dateToIsoUTC(to),
          actualDays,
          periodDays,
          complete,
          amountPaise,
        });
        periodStart = periodEnd;
      }

      const totalInterestPaise = interestDuePaise + runningInterestPaise;
      return {
        principalPaise,
        totalInterestPaise,
        interestDuePaise,
        runningInterestPaise,
        totalPayablePaise: principalPaise + totalInterestPaise,
        totalDays,
        calendar: cal,
        periods,
      };
    }

    // Annual (% per annum) date-to-date modes
    let totalInterestPaise = 0n;
    const periods = [];

    if (convention === "30-360") {
      const d1 = Math.min(start.d, 30);
      const d2 = Math.min(end.d, 30);
      const days360 = (end.y - start.y) * 360 + (end.m - start.m) * 30 + (d2 - d1);
      totalInterestPaise = divRoundBig(
        principalPaise * rateMilliPercent * BigInt(days360),
        100000n * 360n
      );
      periods.push({
        from: dateToIsoUTC(start),
        to: dateToIsoUTC(end),
        actualDays: days360,
        periodDays: 360,
        complete: true,
        amountPaise: totalInterestPaise,
      });
      return {
        principalPaise,
        totalInterestPaise,
        interestDuePaise: totalInterestPaise,
        runningInterestPaise: 0n,
        totalPayablePaise: principalPaise + totalInterestPaise,
        totalDays,
        effectiveDays360: days360,
        calendar: cal,
        periods,
      };
    }

    if (convention === "actual-actual") {
      let cur = start;
      let exactSumScaled = 0n;
      const SCALE = 1000000n;
      while (cur.ms < end.ms) {
        const yearEnd = makeDateUTC(cur.y + 1, 1, 1);
        const segEnd = yearEnd.ms < end.ms ? yearEnd : end;
        const segDays = daysBetween(cur, segEnd);
        const denom = isLeapYear(cur.y) ? 366 : 365;
        const segInterest = divRoundBig(
          principalPaise * rateMilliPercent * BigInt(segDays),
          100000n * BigInt(denom)
        );
        exactSumScaled +=
          (principalPaise * rateMilliPercent * BigInt(segDays) * SCALE) /
          (100000n * BigInt(denom));
        periods.push({
          from: dateToIsoUTC(cur),
          to: dateToIsoUTC(segEnd),
          actualDays: segDays,
          periodDays: denom,
          complete: true,
          amountPaise: segInterest,
        });
        cur = segEnd;
      }
      totalInterestPaise = divRoundBig(exactSumScaled, SCALE);
    } else {
      totalInterestPaise = divRoundBig(
        principalPaise * rateMilliPercent * BigInt(totalDays),
        100000n * 365n
      );
      periods.push({
        from: dateToIsoUTC(start),
        to: dateToIsoUTC(end),
        actualDays: totalDays,
        periodDays: 365,
        complete: true,
        amountPaise: totalInterestPaise,
      });
    }

    return {
      principalPaise,
      totalInterestPaise,
      interestDuePaise: totalInterestPaise,
      runningInterestPaise: 0n,
      totalPayablePaise: principalPaise + totalInterestPaise,
      totalDays,
      calendar: cal,
      periods,
    };
  }

  // Localized labels for calculator outputs
  const I18N = {
    en: {
      principal: "Principal Amount",
      monthlyInterest: "Monthly Interest",
      totalInterest: "Total Interest",
      totalPayable: "Total Payable",
      dueInterest: "Completed Due Periods",
      runningInterest: "Partial / Running Period",
      duration: "Total Duration",
      annualEq: "Annual Equivalent",
      monthlyEq: "Monthly Equivalent",
      yearsShort: "yr",
      monthsShort: "mo",
      daysShort: "days",
      completeStatus: "Complete month",
      partialStatus: "Partial / running",
      annualStatus: "Simple interest",
      errPrincipal: "Enter a valid principal amount greater than ₹0.",
      errRate: "Enter a valid interest rate greater than 0%.",
      errFixed: "Enter a valid monthly fixed interest greater than ₹0.",
      errDuration: "Duration must be greater than 0.",
      errMonths: "Total duration must be at least 1 month.",
      errDates: "End date must be after start date with valid calendar dates.",
      copied: "Copied result summary",
      copyBtn: "Copy result",
      shareTitle: "Byaj Diary Interest Calculation",
      periodCol: "Period",
      daysCol: "Days",
      statusCol: "Type",
      amountCol: "Interest",
      breakdownHdr: "Period-by-period breakdown",
      morePeriods: function (n) {
        return "Showing first 24 of " + n + " periods.";
      },
      summaryLines: function (rows) {
        return rows
          .map(function (r) {
            return r[0] + ": " + r[1];
          })
          .join("\n");
      },
    },
    hi: {
      principal: "मूलधन (Principal)",
      monthlyInterest: "महीने का ब्याज",
      totalInterest: "कुल ब्याज",
      totalPayable: "कुल देय राशि",
      dueInterest: "पूरे हुए महीनों का ब्याज",
      runningInterest: "अधूरे महीने का ब्याज",
      duration: "कुल समय",
      annualEq: "सालाना दर (लगभग)",
      monthlyEq: "महीने की दर (लगभग)",
      yearsShort: "साल",
      monthsShort: "महीने",
      daysShort: "दिन",
      completeStatus: "पूरा महीना",
      partialStatus: "आंशिक / चालू",
      annualStatus: "साधारण ब्याज",
      errPrincipal: "कृपया ₹0 से बड़ा सही मूलधन दर्ज करें।",
      errRate: "कृपया 0% से बड़ी सही ब्याज दर दर्ज करें।",
      errFixed: "कृपया ₹0 से बड़ा सही मासिक ब्याज दर्ज करें।",
      errDuration: "समय 0 से अधिक होना चाहिए।",
      errMonths: "कुल समय कम से कम 1 महीना होना चाहिए।",
      errDates: "आखिरी तारीख शुरू की तारीख के बाद की होनी चाहिए।",
      copied: "हिसाब कॉपी हो गया",
      copyBtn: "परिणाम कॉपी करें",
      shareTitle: "ब्याज डायरी — ब्याज गणना",
      periodCol: "अवधि",
      daysCol: "दिन",
      statusCol: "स्थिति",
      amountCol: "ब्याज",
      breakdownHdr: "महीने-वार विवरण",
      morePeriods: function (n) {
        return "कुल " + n + " में से पहले 24 चरण दिख रहे हैं।";
      },
      summaryLines: function (rows) {
        return rows
          .map(function (r) {
            return r[0] + ": " + r[1];
          })
          .join("\n");
      },
    },
    mr: {
      principal: "मुद्दल रक्कम",
      monthlyInterest: "महिन्याचे व्याज",
      totalInterest: "एकूण व्याज",
      totalPayable: "एकूण देय रक्कम",
      dueInterest: "पूर्ण झालेल्या महिन्यांचे व्याज",
      runningInterest: "अपूर्ण / चालू महिन्याचे व्याज",
      duration: "एकूण कालावधी",
      annualEq: "वार्षिक दर (अंदाजे)",
      monthlyEq: "मासिक दर (अंदाजे)",
      yearsShort: "वर्षे",
      monthsShort: "महिने",
      daysShort: "दिवस",
      completeStatus: "पूर्ण महिना",
      partialStatus: "अपूर्ण / चालू",
      annualStatus: "सरळ व्याज",
      errPrincipal: "कृपया ₹0 पेक्षा जास्त योग्य मुद्दल भरा.",
      errRate: "कृपया 0% पेक्षा जास्त योग्य व्याजदर भरा.",
      errFixed: "कृपया ₹0 पेक्षा जास्त मासिक व्याज भरा.",
      errDuration: "कालावधी 0 पेक्षा जास्त असावा.",
      errMonths: "कालावधी किमान 1 महिना असावा.",
      errDates: "शेवटची तारीख सुरुवातीच्या तारखेनंतरची असावी.",
      copied: "हिशोब कॉपी झाला",
      copyBtn: "निकाल कॉपी करा",
      shareTitle: "व्याज डायरी — व्याज मोजणी",
      periodCol: "कालावधी",
      daysCol: "दिवस",
      statusCol: "प्रकार",
      amountCol: "व्याज",
      breakdownHdr: "टप्प्यानुसार तक्ता",
      morePeriods: function (n) {
        return "एकूण " + n + " पैकी पहिले 24 टप्पे दाखवले आहेत.";
      },
      summaryLines: function (rows) {
        return rows
          .map(function (r) {
            return r[0] + ": " + r[1];
          })
          .join("\n");
      },
    },
  };

  function getLang() {
    if (typeof document === "undefined") return "en";
    const l = (document.documentElement.lang || "en").slice(0, 2);
    return I18N[l] ? l : "en";
  }

  function safeTrack(name, params) {
    if (typeof window !== "undefined" && typeof window.byajTrack === "function") {
      window.byajTrack(name, params);
    }
  }

  function mountWidget(box) {
    const type = box.getAttribute("data-calc");
    const t = I18N[getLang()];
    const errEl = box.querySelector("[data-calc-error]");
    const outMonthly = box.querySelector("[data-out='monthly']");
    const outInterest = box.querySelector("[data-out='interest']");
    const outPrincipal = box.querySelector("[data-out='principal']");
    const outTotal = box.querySelector("[data-out='total']");
    const outExtra1 = box.querySelector("[data-out='extra1']");
    const outExtra2 = box.querySelector("[data-out='extra2']");
    const barPrincipal = box.querySelector("[data-bar='principal']");
    const barInterest = box.querySelector("[data-bar='interest']");
    const breakdownWrap = box.querySelector("[data-breakdown]");
    const copyBtn = box.querySelector("[data-calc-copy]");
    const shareBtn = box.querySelector("[data-calc-share]");
    const resetBtn = box.querySelector("[data-calc-reset]");
    const modeBtns = box.querySelectorAll("[data-calc-mode]");
    const presetBtns = box.querySelectorAll("[data-preset]");

    let activeMode = box.getAttribute("data-mode-default") || (type === "byaj" ? "monthly" : type);
    let lastSummary = "";
    let trackedUsage = false;

    const defaults = {};
    box.querySelectorAll("input, select").forEach(function (el) {
      if (el.name) defaults[el.name] = el.value;
    });

    function showError(msg) {
      if (errEl) {
        errEl.textContent = msg;
        errEl.hidden = !msg;
      }
    }

    function updateBar(pPaise, iPaise) {
      const total = Number(pPaise + iPaise);
      if (!total || !barPrincipal || !barInterest) return;
      const pPct = Math.max(0, Math.min(100, (Number(pPaise) / total) * 100));
      barPrincipal.style.width = pPct.toFixed(1) + "%";
      barInterest.style.width = (100 - pPct).toFixed(1) + "%";
    }

    function toggleModePanels() {
      box.querySelectorAll("[data-show-modes]").forEach(function (el) {
        const allowed = (el.getAttribute("data-show-modes") || "").split(/\s+/);
        el.hidden = allowed.indexOf(activeMode) === -1;
      });
      modeBtns.forEach(function (btn) {
        const isOn = btn.getAttribute("data-calc-mode") === activeMode;
        btn.setAttribute("aria-pressed", isOn ? "true" : "false");
        btn.classList.toggle("active", isOn);
      });
    }

    function renderBreakdown(periods) {
      if (!breakdownWrap) return;
      if (!periods || periods.length === 0) {
        breakdownWrap.innerHTML = "";
        breakdownWrap.hidden = true;
        return;
      }
      breakdownWrap.hidden = false;
      const shown = periods.slice(0, 24);
      let rowsHtml = "";
      shown.forEach(function (p) {
        const statusText = p.periodDays >= 360
          ? t.annualStatus
          : p.complete
          ? t.completeStatus
          : t.partialStatus;
        rowsHtml +=
          "<tr><td>" +
          p.from +
          " → " +
          p.to +
          "</td><td>" +
          p.actualDays +
          " / " +
          p.periodDays +
          "</td><td>" +
          statusText +
          "</td><td><strong>" +
          formatINR(p.amountPaise) +
          "</strong></td></tr>";
      });
      const note =
        periods.length > 24
          ? '<p class="calc-note">' + t.morePeriods(periods.length) + "</p>"
          : "";
      breakdownWrap.innerHTML =
        "<details class='calc-breakdown-details'><summary>" +
        t.breakdownHdr +
        " (" +
        periods.length +
        ")</summary><div class='table-scroll'><table class='calc-table'><thead><tr><th>" +
        t.periodCol +
        "</th><th>" +
        t.daysCol +
        "</th><th>" +
        t.statusCol +
        "</th><th>" +
        t.amountCol +
        "</th></tr></thead><tbody>" +
        rowsHtml +
        "</tbody></table></div>" +
        note +
        "</details>";
    }

    function val(name) {
      const el = box.querySelector("[name='" + name + "']");
      return el ? el.value : "";
    }

    function compute(isUserTrigger) {
      showError("");
      const principalPaise = parsePaise(val("principal"));
      if (principalPaise === null) {
        showError(t.errPrincipal);
        return;
      }

      if (type === "monthly" || (type === "byaj" && activeMode === "monthly")) {
        const rateMilli = parseMilliPercent(val("rate"));
        if (rateMilli === null) {
          showError(t.errRate);
          return;
        }
        const years = Number(val("years") || 0);
        const months = Number(val("months") || 0);
        const totalMonths = Math.round(years * 12 + months);
        if (!Number.isFinite(totalMonths) || totalMonths < 1 || totalMonths > 1200) {
          showError(t.errMonths);
          return;
        }
        const res = calculateMonthlyInterest({
          principalPaise,
          rateMilliPercent: rateMilli,
          months: totalMonths,
        });
        if (outMonthly) outMonthly.textContent = formatINR(res.monthlyInterestPaise);
        if (outInterest) outInterest.textContent = formatINR(res.totalInterestPaise);
        if (outPrincipal) outPrincipal.textContent = formatINR(res.principalPaise);
        if (outTotal) outTotal.textContent = formatINR(res.totalPayablePaise);
        if (outExtra1) outExtra1.textContent = formatPercent(res.annualEquivalentPercent) + " p.a.";
        if (outExtra2) outExtra2.textContent = totalMonths + " " + t.monthsShort;
        updateBar(res.principalPaise, res.totalInterestPaise);
        lastSummary = t.summaryLines([
          [t.principal, formatINR(res.principalPaise)],
          [t.monthlyInterest, formatINR(res.monthlyInterestPaise)],
          [t.totalInterest, formatINR(res.totalInterestPaise)],
          [t.totalPayable, formatINR(res.totalPayablePaise)],
          [t.duration, totalMonths + " " + t.monthsShort],
        ]);
      } else if (type === "fixed" || (type === "byaj" && activeMode === "fixed")) {
        const fixedPaise = parsePaise(val("fixedAmount"));
        if (fixedPaise === null) {
          showError(t.errFixed);
          return;
        }
        const years = Number(val("years") || 0);
        const months = Number(val("months") || 0);
        const totalMonths = Math.round(years * 12 + months);
        if (!Number.isFinite(totalMonths) || totalMonths < 1 || totalMonths > 1200) {
          showError(t.errMonths);
          return;
        }
        const res = calculateFixedInterest({
          principalPaise,
          fixedMonthlyPaise: fixedPaise,
          months: totalMonths,
        });
        if (outMonthly) outMonthly.textContent = formatINR(res.monthlyInterestPaise);
        if (outInterest) outInterest.textContent = formatINR(res.totalInterestPaise);
        if (outPrincipal) outPrincipal.textContent = formatINR(res.principalPaise);
        if (outTotal) outTotal.textContent = formatINR(res.totalPayablePaise);
        if (outExtra1) outExtra1.textContent = formatPercent(res.effectiveMonthlyPercent) + " / mo";
        if (outExtra2) outExtra2.textContent = formatPercent(res.effectiveAnnualPercent) + " p.a.";
        updateBar(res.principalPaise, res.totalInterestPaise);
        lastSummary = t.summaryLines([
          [t.principal, formatINR(res.principalPaise)],
          [t.monthlyInterest, formatINR(res.monthlyInterestPaise)],
          [t.totalInterest, formatINR(res.totalInterestPaise)],
          [t.totalPayable, formatINR(res.totalPayablePaise)],
          [t.duration, totalMonths + " " + t.monthsShort],
        ]);
      } else if (type === "simple" || (type === "byaj" && activeMode === "annual")) {
        const rateMilli = parseMilliPercent(val("annualRate") || val("rate"));
        if (rateMilli === null) {
          showError(t.errRate);
          return;
        }
        const durVal = Number(val("duration") || val("months") || 0);
        const unit = val("unit") || (type === "byaj" ? "months" : "years");
        const yearBasis = Number(val("yearBasis") || 365);
        if (!Number.isFinite(durVal) || durVal <= 0 || durVal > 36500) {
          showError(t.errDuration);
          return;
        }
        const res = calculateSimpleInterest({
          principalPaise,
          annualRateMilliPercent: rateMilli,
          duration: durVal,
          unit,
          daysInYear: yearBasis,
        });
        const avgMonthly =
          res.approxMonths > 0
            ? BigInt(Math.round(Number(res.totalInterestPaise) / res.approxMonths))
            : res.totalInterestPaise;
        if (outMonthly) outMonthly.textContent = formatINR(avgMonthly);
        if (outInterest) outInterest.textContent = formatINR(res.totalInterestPaise);
        if (outPrincipal) outPrincipal.textContent = formatINR(res.principalPaise);
        if (outTotal) outTotal.textContent = formatINR(res.totalPayablePaise);
        if (outExtra1) outExtra1.textContent = formatPercent(res.equivalentMonthlyPercent) + " / mo";
        if (outExtra2) outExtra2.textContent = durVal + " " + unit;
        updateBar(res.principalPaise, res.totalInterestPaise);
        lastSummary = t.summaryLines([
          [t.principal, formatINR(res.principalPaise)],
          [t.totalInterest, formatINR(res.totalInterestPaise)],
          [t.totalPayable, formatINR(res.totalPayablePaise)],
          [t.monthlyEq, formatPercent(res.equivalentMonthlyPercent)],
        ]);
      } else if (type === "date") {
        const dateMode = val("dateMode") || activeMode || "monthly";
        const startDate = val("startDate");
        const endDate = val("endDate");
        const dueDayInput = box.querySelector("[name='dueDay']");
        const dueDay = dueDayInput && dueDayInput.value ? Number(dueDayInput.value) : undefined;
        const convention = val("convention") || "actual-365";
        let rateMilli = 0n;
        let fixedPaise = 0n;

        if (dateMode === "fixed") {
          fixedPaise = parsePaise(val("fixedAmount"));
          if (fixedPaise === null) {
            showError(t.errFixed);
            return;
          }
        } else {
          rateMilli = parseMilliPercent(val("rate"));
          if (rateMilli === null) {
            showError(t.errRate);
            return;
          }
        }

        const res = calculateDateInterest({
          principalPaise,
          mode: dateMode,
          rateMilliPercent: rateMilli,
          fixedMonthlyPaise: fixedPaise,
          startDate,
          endDate,
          dueDay,
          convention,
        });
        if (res.error) {
          showError(t.errDates);
          renderBreakdown([]);
          return;
        }
        const durText =
          (res.calendar.years ? res.calendar.years + " " + t.yearsShort + " " : "") +
          (res.calendar.months ? res.calendar.months + " " + t.monthsShort + " " : "") +
          res.calendar.days +
          " " +
          t.daysShort +
          " (" +
          res.totalDays +
          " " +
          t.daysShort +
          ")";
        if (outMonthly) outMonthly.textContent = durText;
        if (outInterest) outInterest.textContent = formatINR(res.totalInterestPaise);
        if (outPrincipal) outPrincipal.textContent = formatINR(res.principalPaise);
        if (outTotal) outTotal.textContent = formatINR(res.totalPayablePaise);
        if (outExtra1) outExtra1.textContent = formatINR(res.interestDuePaise);
        if (outExtra2) outExtra2.textContent = formatINR(res.runningInterestPaise);
        updateBar(res.principalPaise, res.totalInterestPaise);
        renderBreakdown(res.periods);
        lastSummary = t.summaryLines([
          [t.principal, formatINR(res.principalPaise)],
          [t.duration, durText],
          [t.dueInterest, formatINR(res.interestDuePaise)],
          [t.runningInterest, formatINR(res.runningInterestPaise)],
          [t.totalInterest, formatINR(res.totalInterestPaise)],
          [t.totalPayable, formatINR(res.totalPayablePaise)],
        ]);
      }

      if (isUserTrigger && !trackedUsage) {
        trackedUsage = true;
        // Strictly send only anonymous tool identifiers; never financial inputs.
        safeTrack("calculator_used", { calculator_type: type, rate_mode: activeMode });
      }
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeMode = btn.getAttribute("data-calc-mode");
        const dateModeSelect = box.querySelector("[name='dateMode']");
        if (dateModeSelect) dateModeSelect.value = activeMode;
        toggleModePanels();
        compute(true);
      });
    });

    presetBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const p = btn.getAttribute("data-p");
        const r = btn.getAttribute("data-r");
        const m = btn.getAttribute("data-m");
        const u = btn.getAttribute("data-u");
        const f = btn.getAttribute("data-f");
        if (p && box.querySelector("[name='principal']")) box.querySelector("[name='principal']").value = p;
        if (r && box.querySelector("[name='rate']")) box.querySelector("[name='rate']").value = r;
        if (r && box.querySelector("[name='annualRate']")) box.querySelector("[name='annualRate']").value = r;
        if (f && box.querySelector("[name='fixedAmount']")) box.querySelector("[name='fixedAmount']").value = f;
        if (m && box.querySelector("[name='months']")) box.querySelector("[name='months']").value = m;
        if (m && box.querySelector("[name='duration']")) box.querySelector("[name='duration']").value = m;
        if (box.querySelector("[name='years']")) box.querySelector("[name='years']").value = "0";
        if (u && box.querySelector("[name='unit']")) box.querySelector("[name='unit']").value = u;
        compute(true);
      });
    });

    box.querySelectorAll("input, select").forEach(function (el) {
      el.addEventListener("input", function () {
        if (el.name === "startDate") {
          const parsed = parseIsoDateUTC(el.value);
          const dueDayEl = box.querySelector("[name='dueDay']");
          if (parsed && dueDayEl && !dueDayEl.dataset.touched) {
            dueDayEl.value = String(parsed.d);
          }
        }
        if (el.name === "dueDay") {
          el.dataset.touched = "1";
        }
        if (el.name === "dateMode") {
          activeMode = el.value;
          toggleModePanels();
        }
        compute(true);
      });
      el.addEventListener("change", function () {
        if (el.name === "dateMode") {
          activeMode = el.value;
          toggleModePanels();
        }
        compute(true);
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        Object.keys(defaults).forEach(function (k) {
          const el = box.querySelector("[name='" + k + "']");
          if (el) {
            el.value = defaults[k];
            delete el.dataset.touched;
          }
        });
        activeMode = box.getAttribute("data-mode-default") || (type === "byaj" ? "monthly" : type);
        toggleModePanels();
        compute(false);
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!lastSummary || !navigator.clipboard) return;
        navigator.clipboard.writeText(lastSummary).then(function () {
          const prev = copyBtn.textContent;
          copyBtn.textContent = t.copied;
          setTimeout(function () {
            copyBtn.textContent = prev || t.copyBtn;
          }, 1800);
        }).catch(function () {});
      });
    }

    if (shareBtn) {
      if (!navigator.share) {
        shareBtn.hidden = true;
      } else {
        shareBtn.addEventListener("click", function () {
          if (!lastSummary) return;
          navigator.share({
            title: t.shareTitle,
            text: lastSummary,
          }).catch(function () {});
        });
      }
    }

    toggleModePanels();
    compute(false);
  }

  function mountAll() {
    document.querySelectorAll("[data-calc]").forEach(mountWidget);
  }

  return {
    divRoundBig,
    parsePaise,
    parseMilliPercent,
    formatINR,
    calculateMonthlyInterest,
    calculateFixedInterest,
    calculateSimpleInterest,
    calculateDateInterest,
    mountAll,
  };
});
