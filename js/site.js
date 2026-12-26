const CONTACT_EMAIL = "";

function currentLang() {
  return localStorage.getItem("lk_lang") === "hi" ? "hi" : "en";
}

function applyLang(lang) {
  localStorage.setItem("lk_lang", lang);
  document.documentElement.lang = lang === "hi" ? "hi" : "en";
  document.querySelectorAll("[data-en]").forEach((el) => {
    const text = lang === "hi" ? el.getAttribute("data-hi") : el.getAttribute("data-en");
    if (text) el.textContent = text;
  });
  document.querySelectorAll("[data-en-placeholder]").forEach((el) => {
    el.placeholder = lang === "hi"
      ? el.getAttribute("data-hi-placeholder")
      : el.getAttribute("data-en-placeholder");
  });
  document.querySelectorAll("[data-en-alt]").forEach((el) => {
    const alt = lang === "hi" ? el.getAttribute("data-hi-alt") : el.getAttribute("data-en-alt");
    if (alt) el.alt = alt;
  });
  document.querySelectorAll("img[data-screen]").forEach((img) => {
    img.src = "images/screens/" + lang + "_" + img.getAttribute("data-screen") + ".png";
  });
  const toggle = document.querySelector("[data-lang-toggle]");
  if (toggle) toggle.textContent = lang === "hi" ? "English" : "हिंदी";
  document.title = document.documentElement.getAttribute(
    lang === "hi" ? "data-title-hi" : "data-title-en"
  ) || document.title;
}

document.addEventListener("DOMContentLoaded", () => {
  applyLang(currentLang());

  const toggle = document.querySelector("[data-lang-toggle]");
  if (toggle) {
    toggle.addEventListener("click", () => {
      applyLang(currentLang() === "hi" ? "en" : "hi");
    });
  }

  const menu = document.querySelector("[data-menu]");
  const nav = document.querySelector(".nav");
  if (menu && nav) {
    menu.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      menu.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menu.setAttribute("aria-expanded", "false");
      });
    });
  }

  const form = document.querySelector("[data-contact-form]");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const status = form.querySelector("[data-form-status]");
      const lang = currentLang();
      if (!CONTACT_EMAIL) {
        status.textContent = lang === "hi"
          ? "डेवलपर का ईमेल अभी इस पेज पर नहीं डाला गया है। Play Store लिस्टिंग से पहले यहाँ जोड़ा जाएगा।"
          : "The developer email is not on this page yet. It will be added here before the Play Store listing.";
        return;
      }
      const name = form.name.value.trim();
      const message = form.message.value.trim();
      const subject = encodeURIComponent("Loan Khata: " + name);
      const body = encodeURIComponent(message);
      window.location.href = "mailto:" + CONTACT_EMAIL + "?subject=" + subject + "&body=" + body;
    });
  }
});
