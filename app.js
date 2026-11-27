/* =========================================================
   SKY CRED — application logic
   Vanilla JS. No build step.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   Configuration
   --------------------------------------------------------- */

const CONFIG = Object.freeze({
  apiKey: "c70ecabf7a4e49848da182359261811",
  apiBase: "https://api.weatherapi.com/v1/current.json",
  defaultCity: "Mumbai",
  popularCities: [
    "Mumbai",
    "Delhi",
    "Bengaluru",
    "Hyderabad",
    "Chennai",
    "Kolkata",
    "Pune",
    "Ahmedabad",
    "New York",
    "London",
  ],
});

/* Condition code groups from WeatherAPI's condition codes. */
const RAIN_CODES = new Set([
  1063, 1072, 1087, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192,
  1195, 1198, 1201, 1240, 1243, 1246, 1273, 1276, 1279, 1282,
]);
const SNOW_CODES = new Set([
  1066, 1069, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225,
  1237, 1249, 1252, 1255, 1258, 1261, 1264,
]);

/* ---------------------------------------------------------
   State
   --------------------------------------------------------- */

const state = {
  city: CONFIG.defaultCity,
  data: null,
  rawText: "",
  personality: null,
  view: "formatted",
  controller: null,
  requestSeq: 0,
  lastAttemptCity: CONFIG.defaultCity,
  status: "idle",
};

/* ---------------------------------------------------------
   DOM
   --------------------------------------------------------- */

const $ = (id) => document.getElementById(id);

const els = {
  form: $("search-form"),
  field: $("search-field"),
  input: $("city-input"),
  clearBtn: $("clear-btn"),
  searchBtn: $("search-btn"),
  searchError: $("search-error"),
  chips: $("city-chips"),

  banner: $("status-banner"),
  bannerTitle: $("status-title"),
  bannerMessage: $("status-message"),
  retryBtn: $("retry-btn"),
  live: $("live-status"),

  weatherCard: $("weather-card"),
  scoreCard: $("score-card"),
  cityName: $("city-name"),
  country: $("country"),
  localTime: $("local-time"),
  conditionIcon: $("condition-icon"),
  conditionText: $("condition-text"),
  tempC: $("temp-c"),
  feelsLike: $("feels-like"),
  tempF: $("temp-f"),
  lastUpdated: $("last-updated"),
  region: $("region"),

  gauge: $("gauge"),
  scoreValue: $("score-value"),
  personalityTitle: $("personality-title"),
  personalityDesc: $("personality-desc"),

  humidityValue: $("humidity-value"),
  humidityBar: $("humidity-bar"),
  humidityNote: $("humidity-note"),
  windValue: $("wind-value"),
  windBar: $("wind-bar"),
  windNote: $("wind-note"),
  uvValue: $("uv-value"),
  uvBar: $("uv-bar"),
  uvNote: $("uv-note"),

  detailsCity: $("details-city"),
  cloudValue: $("cloud-value"),
  visibilityValue: $("visibility-value"),
  pressureValue: $("pressure-value"),
  windDetail: $("wind-detail"),
  tempFDetail: $("temp-f-detail"),
  updatedDetail: $("updated-detail"),

  tabFormatted: $("tab-formatted"),
  tabRaw: $("tab-raw"),
  jsonPanel: $("json-panel"),
  copyBtn: $("copy-btn"),
  copyLabel: $("copy-label"),
};

/* ---------------------------------------------------------
   Helpers
   --------------------------------------------------------- */

class WeatherError extends Error {
  constructor(title, message, retryable = true) {
    super(message);
    this.name = "WeatherError";
    this.title = title;
    this.retryable = retryable;
  }
}

function num(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseApiLocalTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value || "");
  if (!match) return null;
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5])
  );
}

function formatCityTime(value) {
  const date = parseApiLocalTime(value);
  if (!date) return value || "—";
  const day = date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} · ${time}`;
}

function formatUpdated(value) {
  const date = parseApiLocalTime(value);
  if (!date) return value || "—";
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function iconUrl(icon) {
  if (!icon) return "";
  return icon.startsWith("http") ? icon : `https:${icon}`;
}

/* ---------------------------------------------------------
   Interpretation
   --------------------------------------------------------- */

function isRainy(current) {
  const text = (current.condition?.text || "").toLowerCase();
  return (
    RAIN_CODES.has(Number(current.condition?.code)) ||
    /rain|drizzle|shower|thunder|sleet/.test(text)
  );
}

function isSnowy(current) {
  const text = (current.condition?.text || "").toLowerCase();
  return (
    SNOW_CODES.has(Number(current.condition?.code)) ||
    /snow|blizzard|ice|freezing rain/.test(text)
  );
}

function isWindy(current) {
  const text = (current.condition?.text || "").toLowerCase();
  return /wind/.test(text) || Number(current.wind_kph) >= 30;
}

/**
 * Priority order for overlapping conditions:
 * snow > rain > very cold > very hot > windy > pleasant > mixed.
 */
function getPersonality(current) {
  const temp = Number(current.temp_c);
  const humidity = Number(current.humidity);

  if (isSnowy(current)) {
    return {
      key: "snow",
      title: "Snow Globe",
      desc: "Snowy conditions. Layer up and watch your step.",
    };
  }

  if (isRainy(current)) {
    return {
      key: "rain",
      title: "Rain Check",
      desc: "Carry an umbrella before stepping out.",
    };
  }

  if (temp <= 10) {
    return {
      key: "cold",
      title: "Freeze Frame",
      desc: "Bone-chilling cold. Bundle up tight.",
    };
  }

  if (temp >= 35) {
    return {
      key: "hot",
      title: "Sun Alert",
      desc: "Stay hydrated and avoid excessive sun exposure.",
    };
  }

  if (isWindy(current)) {
    return {
      key: "wind",
      title: "Breezy Mode",
      desc: "Expect strong winds. Dress accordingly.",
    };
  }

  if (temp >= 12 && temp <= 33 && humidity <= 85) {
    return {
      key: "pleasant",
      title: "Perfect Day",
      desc: "Great weather to step outside.",
    };
  }

  return {
    key: "mixed",
    title: "Sky Watcher",
    desc: "Conditions are a mixed bag. Check the details before heading out.",
  };
}

function computeSkyScore(current, personality) {
  const temp = Number(current.temp_c);
  const humidity = Number(current.humidity);
  const wind = Number(current.wind_kph);
  const uv = Number(current.uv);

  let score = 100;
  score -= Math.min(Math.abs(temp - 24) * 2, 36);

  if (humidity > 55) score -= Math.min((humidity - 55) * 0.45, 20);
  if (wind > 18) score -= Math.min((wind - 18) * 1.1, 22);
  score -= Math.min(Math.max(uv, 0) * 3, 18);

  if (personality.key === "rain") score -= 28;
  if (personality.key === "snow") score -= 20;
  if (Number(current.cloud) > 80) score -= 5;

  return clamp(Math.round(score), 10, 99);
}

function scoreBand(score) {
  if (score >= 75) return "high";
  if (score >= 50) return "mid";
  return "low";
}

function humidityNote(value) {
  if (value < 30) return "Dry air";
  if (value < 60) return "Comfortable humidity";
  if (value < 80) return "Feels humid";
  return "Very humid";
}

function windNote(value) {
  if (value < 12) return "Light breeze";
  if (value < 30) return "Moderate breeze";
  if (value < 50) return "Strong breeze";
  return "Very strong winds";
}

function uvNote(value) {
  if (value <= 2) return "Low exposure risk";
  if (value <= 5) return "Use sunscreen";
  if (value <= 7) return "Protect your skin";
  if (value <= 10) return "Limit sun exposure";
  return "Avoid direct sun";
}

/* ---------------------------------------------------------
   Rendering
   --------------------------------------------------------- */

function renderChips() {
  const fragment = document.createDocumentFragment();

  CONFIG.popularCities.forEach((city) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.dataset.city = city;
    button.textContent = city;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      els.input.value = city;
      els.clearBtn.hidden = false;
      clearFieldError();
      setActiveChip(city);
      requestWeather(city);
    });
    fragment.appendChild(button);
  });

  els.chips.appendChild(fragment);
  setActiveChip(CONFIG.defaultCity);
}

function setActiveChip(city) {
  const target = String(city || "").toLowerCase();
  els.chips.querySelectorAll(".chip").forEach((chip) => {
    const isActive = chip.dataset.city.toLowerCase() === target;
    chip.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function renderWeather(data) {
  const { location, current } = data;
  const personality = getPersonality(current);
  const score = computeSkyScore(current, personality);

  state.personality = personality;

  els.cityName.textContent = location.name || "—";
  els.country.textContent = location.country || "—";
  els.localTime.textContent = formatCityTime(location.localtime);
  els.region.textContent = [location.region, location.country]
    .filter(Boolean)
    .join(", ");

  const icon = iconUrl(current.condition?.icon);
  if (icon) {
    els.conditionIcon.src = icon;
  } else {
    els.conditionIcon.removeAttribute("src");
  }
  els.conditionIcon.alt = "";
  els.conditionText.textContent = current.condition?.text || "—";

  els.tempC.textContent = num(current.temp_c);
  els.feelsLike.textContent = `Feels like ${num(current.feelslike_c)}°C`;
  els.tempF.textContent = `${num(current.temp_f)}°F`;
  els.lastUpdated.textContent = `Updated ${formatUpdated(current.last_updated)}`;

  els.scoreValue.textContent = String(score);
  els.gauge.style.setProperty("--score", String(score));
  els.gauge.dataset.band = scoreBand(score);
  els.gauge.setAttribute(
    "aria-label",
    `Sky score ${score} out of 100. ${personality.title}. ${personality.desc}`
  );
  els.personalityTitle.textContent = personality.title;
  els.personalityDesc.textContent = personality.desc;

  const humidity = Number(current.humidity);
  const wind = Number(current.wind_kph);
  const uv = Number(current.uv);

  els.humidityValue.textContent = num(humidity);
  els.humidityBar.style.width = `${clamp(humidity, 0, 100)}%`;
  els.humidityNote.textContent = humidityNote(humidity);

  els.windValue.textContent = num(wind);
  els.windBar.style.width = `${clamp((wind / 60) * 100, 0, 100)}%`;
  els.windNote.textContent = windNote(wind);

  els.uvValue.textContent = num(uv);
  els.uvBar.style.width = `${clamp((uv / 12) * 100, 0, 100)}%`;
  els.uvNote.textContent = uvNote(uv);

  els.detailsCity.textContent = location.name || "—";
  els.cloudValue.textContent = `${num(current.cloud)}%`;
  els.visibilityValue.textContent = `${num(current.vis_km)} km`;
  els.pressureValue.textContent = `${num(current.pressure_mb)} mb`;
  els.windDetail.textContent = `${num(wind)} km/h · ${current.wind_dir || "—"}`;
  els.tempFDetail.textContent = `${num(current.temp_f)}°F`;
  els.updatedDetail.textContent = formatUpdated(current.last_updated);

  renderJson();
}

function currentJsonText() {
  if (!state.data) return "";
  return state.view === "formatted"
    ? JSON.stringify(state.data, null, 2)
    : state.rawText;
}

function renderJson() {
  const text = currentJsonText();
  els.jsonPanel.textContent = text || "No API response yet.";
  els.jsonPanel.scrollTop = 0;
  els.jsonPanel.setAttribute("aria-labelledby", `tab-${state.view}`);
  els.copyBtn.disabled = !state.data;
}

function setView(view) {
  if (view !== "formatted" && view !== "raw") return;
  state.view = view;

  const formattedActive = view === "formatted";
  els.tabFormatted.setAttribute("aria-selected", String(formattedActive));
  els.tabFormatted.tabIndex = formattedActive ? 0 : -1;
  els.tabRaw.setAttribute("aria-selected", String(!formattedActive));
  els.tabRaw.tabIndex = formattedActive ? -1 : 0;
  renderJson();
}

/* ---------------------------------------------------------
   UI state
   --------------------------------------------------------- */

function setLoading(isLoading) {
  els.searchBtn.disabled = isLoading;
  els.searchBtn.classList.toggle("is-loading", isLoading);
  els.weatherCard.classList.toggle("is-loading", isLoading);
  els.scoreCard.classList.toggle("is-loading", isLoading);
  els.weatherCard.setAttribute("aria-busy", String(isLoading));
  els.scoreCard.setAttribute("aria-busy", String(isLoading));
}

function announce(message) {
  els.live.textContent = message;
}

function clearError() {
  els.banner.hidden = true;
  els.bannerTitle.textContent = "";
  els.bannerMessage.textContent = "";
}

function showError(title, message) {
  els.bannerTitle.textContent = title;
  els.bannerMessage.textContent = message;
  els.banner.hidden = false;
  els.retryBtn.hidden = false;
  announce(`${title}. ${message}`);
}

function showFieldError(message) {
  els.searchError.textContent = message;
  els.searchError.hidden = false;
  els.field.classList.add("is-invalid");
}

function clearFieldError() {
  els.searchError.hidden = true;
  els.searchError.textContent = "";
  els.field.classList.remove("is-invalid");
}

/* ---------------------------------------------------------
   API
   --------------------------------------------------------- */

function describeApiFailure(status, payload) {
  const code = payload?.error?.code;
  const serverMessage = payload?.error?.message;

  if (code === 1006 || (status === 400 && /no matching location/i.test(serverMessage || ""))) {
    return new WeatherError(
      "City not found",
      "We couldn't find that place. Check the spelling and try again."
    );
  }

  if (code === 2007 || status === 429) {
    return new WeatherError(
      "Temporary service error",
      "The weather service is busy right now. Please try again in a moment."
    );
  }

  if ([2006, 2008, 2009].includes(code) || status === 401 || status === 403) {
    return new WeatherError(
      "API configuration error",
      "The weather API key is invalid, disabled, or not authorised for this request."
    );
  }

  if (status >= 500) {
    return new WeatherError(
      "Service unavailable",
      "The weather service is temporarily unavailable. Please try again shortly."
    );
  }

  if (status === 408 || status === 504) {
    return new WeatherError(
      "The request timed out",
      "The weather service took too long to respond. Please retry."
    );
  }

  return new WeatherError(
    "Something went wrong",
    "We received an unexpected response from the weather service. Please try again."
  );
}

async function requestWeather(city) {
  const query = String(city || "").trim();

  if (!query) {
    showFieldError("Enter a city name to check the weather.");
    els.input.focus();
    return;
  }

  clearFieldError();
  clearError();

  const seq = ++state.requestSeq;
  state.lastAttemptCity = query;
  state.status = "loading";

  if (state.controller) state.controller.abort();
  state.controller = new AbortController();

  setLoading(true);
  announce(`Fetching current weather for ${query}.`);

  const url = new URL(CONFIG.apiBase);
  url.searchParams.set("key", CONFIG.apiKey);
  url.searchParams.set("q", query);

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: state.controller.signal,
      headers: { Accept: "application/json" },
    });

    const text = await response.text();
    let payload = null;

    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw describeApiFailure(response.status, payload);
    }

    if (!payload || !payload.location || !payload.current) {
      throw new WeatherError(
        "Something went wrong",
        "The weather service returned an incomplete response. Please try again."
      );
    }

    if (seq !== state.requestSeq) return;

    state.data = payload;
    state.rawText = text;
    state.city = payload.location.name || query;
    state.status = "success";

    renderWeather(payload);
    setActiveChip(state.city);
    els.input.value = state.city;
    els.clearBtn.hidden = false;

    setLoading(false);
    announce(`Weather updated for ${state.city}.`);
  } catch (error) {
    if (error.name === "AbortError") return;
    if (seq !== state.requestSeq) return;

    state.status = "error";
    setLoading(false);

    let weatherError = error;
    if (!(error instanceof WeatherError)) {
      weatherError = new WeatherError(
        "No internet connection",
        "We couldn't reach the weather service. Check your connection and try again."
      );
    }

    showError(weatherError.title, weatherError.message);

    if (!state.data) {
      els.jsonPanel.textContent = "No API response available.";
    }
  } finally {
    if (seq === state.requestSeq) {
      state.controller = null;
      setLoading(false);
    }
  }
}

/* ---------------------------------------------------------
   Events
   --------------------------------------------------------- */

function handleSubmit(event) {
  event.preventDefault();
  const city = els.input.value.trim();
  requestWeather(city);
}

function handleCopy() {
  if (!state.data) return;

  const text = currentJsonText();

  copyToClipboard(text).then((copied) => {
    if (!copied) {
      announce("Copy failed. Select the JSON and copy it manually.");
      return;
    }

    els.copyLabel.textContent = "Copied";
    els.copyBtn.classList.add("is-copied");
    window.setTimeout(() => {
      els.copyLabel.textContent = "Copy";
      els.copyBtn.classList.remove("is-copied");
    }, 1600);
    announce("JSON copied to clipboard.");
  });
}

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, reject) => {
          window.setTimeout(() => reject(new Error("Clipboard timeout")), 1200);
        }),
      ]);
      return true;
    } catch {
      /* Fall through to the legacy path. */
    }
  }

  return fallbackCopy(text);
}

function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

function handleTabKeydown(event) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const next = state.view === "formatted" ? "raw" : "formatted";
  setView(next);
  (next === "formatted" ? els.tabFormatted : els.tabRaw).focus();
}

function init() {
  renderChips();
  els.copyBtn.disabled = true;

  els.form.addEventListener("submit", handleSubmit);

  els.input.addEventListener("input", () => {
    els.clearBtn.hidden = els.input.value.length === 0;
    clearFieldError();
  });

  els.clearBtn.addEventListener("click", () => {
    els.input.value = "";
    els.clearBtn.hidden = true;
    clearFieldError();
    els.input.focus();
  });

  els.retryBtn.addEventListener("click", () => {
    requestWeather(state.lastAttemptCity || state.city || CONFIG.defaultCity);
  });

  els.tabFormatted.addEventListener("click", () => setView("formatted"));
  els.tabRaw.addEventListener("click", () => setView("raw"));
  els.tabFormatted.addEventListener("keydown", handleTabKeydown);
  els.tabRaw.addEventListener("keydown", handleTabKeydown);

  els.copyBtn.addEventListener("click", handleCopy);

  requestWeather(CONFIG.defaultCity);
}

init();
