const CONTACT_EMAIL = "";

function pageLang() {
  return document.documentElement.lang === "hi" ? "hi" : "en";
}

document.addEventListener("DOMContentLoaded", () => {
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
      const lang = pageLang();
      if (!CONTACT_EMAIL) {
        status.textContent = lang === "hi"
          ? "डेवलपर का ईमेल अभी इस पेज पर नहीं डाला गया है। Play Store लिस्टिंग से पहले यहाँ जोड़ा जाएगा।"
          : "The developer email is not on this page yet. It will be added here before the Play Store listing.";
        return;
      }
      const name = form.name.value.trim();
      const message = form.message.value.trim();
      const subject = encodeURIComponent("Byaj Diary: " + name);
      const body = encodeURIComponent(message);
      window.location.href = "mailto:" + CONTACT_EMAIL + "?subject=" + subject + "&body=" + body;
    });
  }
});
