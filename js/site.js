const SITE_CONFIG = {
  // Set your verified public support email before Play Store / Cashfree review.
  contactEmail: "",
  // Flip playStoreLive to true only after com.byaj.diary is publicly live on Google Play.
  playStoreLive: false,
  playStoreUrl: "https://play.google.com/store/apps/details?id=com.byaj.diary",
  // Optional Google Analytics 4 Measurement ID (e.g., "G-XXXXXXXXXX").
  // Leave blank to disable analytics completely.
  ga4MeasurementId: "",
};

const BLOCKED_EVENT_KEYS = new Set([
  "amount",
  "principal",
  "rate",
  "interest",
  "total",
  "mobile",
  "phone",
  "name",
  "party",
  "date",
  "startDate",
  "endDate",
  "pin",
]);

function pageLang() {
  const l = (document.documentElement.lang || "en").slice(0, 2);
  if (l === "hi" || l === "mr") return l;
  return "en";
}

function initAnalytics() {
  if (!SITE_CONFIG.ga4MeasurementId) return;
  const id = SITE_CONFIG.ga4MeasurementId.trim();
  if (!/^G-[A-Z0-9]+$/i.test(id)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, { anonymize_ip: true });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
  document.head.appendChild(script);
}

window.byajTrack = function (eventName, params) {
  if (typeof window.gtag !== "function") return;
  const clean = {};
  if (params && typeof params === "object") {
    Object.keys(params).forEach((k) => {
      if (!BLOCKED_EVENT_KEYS.has(k)) {
        clean[k] = String(params[k]).slice(0, 80);
      }
    });
  }
  window.gtag("event", eventName, clean);
};

document.addEventListener("DOMContentLoaded", () => {
  initAnalytics();

  const lang = pageLang();
  const pageType = document.body.getAttribute("data-page-type");
  if (pageType === "feature") {
    window.byajTrack("feature_page_visit", { page_slug: window.location.pathname });
  } else if (pageType === "blog") {
    window.byajTrack("blog_article_visit", { page_slug: window.location.pathname, lang });
  }

  // Mobile navigation toggle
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

  // Accessible dropdown toggle
  document.querySelectorAll("[data-dropdown-btn]").forEach((btn) => {
    const group = btn.closest(".nav-group");
    if (!group) return;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const open = group.classList.toggle("open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", (e) => {
      if (!group.contains(e.target)) {
        group.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        group.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      }
    });
  });

  // Language switcher event tracking
  document.querySelectorAll(".lang-switch a[hreflang]").forEach((a) => {
    a.addEventListener("click", () => {
      window.byajTrack("language_switch", { target_lang: a.getAttribute("hreflang") || "" });
    });
  });

  // App Download CTA handling (Coming Soon until Play Store listing is live)
  document.querySelectorAll("[data-download-btn]").forEach((btn) => {
    if (SITE_CONFIG.playStoreLive) {
      btn.setAttribute("href", SITE_CONFIG.playStoreUrl);
      btn.setAttribute("target", "_blank");
      btn.setAttribute("rel", "noopener noreferrer");
    }
    btn.addEventListener("click", (e) => {
      window.byajTrack("download_cta_click", {
        source_page: window.location.pathname,
        status: SITE_CONFIG.playStoreLive ? "live" : "coming_soon",
      });
      if (!SITE_CONFIG.playStoreLive) {
        const href = btn.getAttribute("href") || "";
        if (href.startsWith("#") || href === window.location.pathname) {
          e.preventDefault();
          const feedback = btn.parentElement && btn.parentElement.querySelector("[data-download-feedback]");
          if (feedback) {
            feedback.hidden = false;
            feedback.textContent =
              lang === "hi"
                ? "ब्याज डायरी (com.byaj.diary) अभी Google Play पर प्रकाशन के लिए तैयार हो रही है। लिस्टिंग लाइव होते ही यहाँ से आधिकारिक डाउनलोड लिंक शुरू हो जाएगा।"
                : lang === "mr"
                ? "Byaj Diary (com.byaj.diary) अद्याप Google Play वर प्रकाशित झालेले नाही. Play Store लिंक लाइव्ह होताच डाउनलोड बटण सुरू होईल."
                : "Byaj Diary (com.byaj.diary) is not yet published on Google Play. The official Play Store link will be activated here as soon as the listing goes live.";
          }
        }
      }
    });
  });

  // Contact form handling
  const form = document.querySelector("[data-contact-form]");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const status = form.querySelector("[data-form-status]");
      if (!SITE_CONFIG.contactEmail) {
        status.textContent =
          lang === "hi"
            ? "डेवलपर का ईमेल अभी इस पेज पर नहीं डाला गया है। Play Store लिस्टिंग से पहले यहाँ जोड़ा जाएगा।"
            : "The verified support email is not published on this page yet. It will be added here before the Play Store listing.";
        return;
      }
      const name = form.name.value.trim();
      const message = form.message.value.trim();
      const subject = encodeURIComponent("Byaj Diary: " + name);
      const body = encodeURIComponent(message);
      window.location.href = "mailto:" + SITE_CONFIG.contactEmail + "?subject=" + subject + "&body=" + body;
    });
  }

  // Blog category/language filter progressive enhancement
  const filterBtns = document.querySelectorAll("[data-blog-filter]");
  const blogCards = document.querySelectorAll("[data-blog-lang]");
  if (filterBtns.length && blogCards.length) {
    filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-blog-filter");
        filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
        blogCards.forEach((card) => {
          const cardLang = card.getAttribute("data-blog-lang");
          card.hidden = target !== "all" && cardLang !== target;
        });
      });
    });
  }
});
