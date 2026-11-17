'use strict';

/** Atmos — Vanilla JavaScript, sin librerías ni claves API. */
const API = {
  weather: 'https://api.open-meteo.com/v1/forecast',
  cities: 'https://geocoding-api.open-meteo.com/v1/search'
};
const KEY = 'atmos-preferences-v1';
const CUSCO = Object.freeze({ id: 3941584, name: 'Cusco', admin1: 'Cusco', country: 'Perú', country_code: 'PE', latitude: -13.5319, longitude: -71.9675 });
const $ = (selector) => document.querySelector(selector);

const els = {
  unitC: $('#unitC'), unitF: $('#unitF'), form: $('#searchForm'), input: $('#cityInput'), results: $('#searchResults'),
  location: $('#locationBtn'), favoritesSection: $('#favoritesSection'), favoritesList: $('#favoritesList'),
  notice: $('#notice'), weather: $('#weatherView'), errorScreen: $('#errorScreen'), errorDescription: $('#errorDescription'), retry: $('#retryBtn'),
  cityTitle: $('#cityTitle'), citySubtitle: $('#citySubtitle'), localDate: $('#localDate'), localTime: $('#localTime'),
  favorite: $('#favoriteButton'), currentTemp: $('#currentTemp'), currentUnit: $('#currentUnit'), currentCondition: $('#currentCondition'),
  currentRange: $('#currentRange'), mainIcon: $('#mainWeatherIcon use'), updatedAt: $('#updatedAt'), refresh: $('#refreshBtn'),
  feels: $('#feelsLike'), humidity: $('#humidity'), wind: $('#windSpeed'), precip: $('#precipitation'),
  hourly: $('#hourlyList'), daily: $('#dailyList')
};

function readPreferences() {
  try {
    const pref = JSON.parse(localStorage.getItem(KEY) || '{}');
    return pref && typeof pref === 'object' ? pref : {};
  } catch { return {}; }
}

function validPlace(raw) {
  if (!raw || typeof raw.name !== 'string' || raw.name.length > 130 ||
      !Number.isFinite(Number(raw.latitude)) || !Number.isFinite(Number(raw.longitude))) return null;
  const lat = Number(raw.latitude), lon = Number(raw.longitude);
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return {
    id: raw.id !== null && raw.id !== undefined && Number.isFinite(Number(raw.id)) ? Number(raw.id) : null,
    name: raw.name.trim(), country: String(raw.country || '').slice(0, 100),
    country_code: String(raw.country_code || '').slice(0, 4),
    admin1: String(raw.admin1 || '').slice(0, 100), latitude: lat, longitude: lon,
    isGeo: Boolean(raw.isGeo)
  };
}

const preferences = readPreferences();
const savedPlace = validPlace(preferences.place);
const state = {
  place: savedPlace && !savedPlace.isGeo ? savedPlace : { ...CUSCO },
  lastManualPlace: savedPlace && !savedPlace.isGeo ? savedPlace : { ...CUSCO },
  unit: preferences.unit === 'F' ? 'F' : 'C',
  favorites: Array.isArray(preferences.favorites)
    ? preferences.favorites.map(validPlace).filter((p) => p && !p.isGeo).slice(0, 6) : [],
  forecast: null,
  weatherRequest: null,
  weatherSeq: 0,
  searchRequest: null,
  searchTimer: null,
  suggestions: []
};

function savePreferences() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      unit: state.unit,
      favorites: state.favorites,
      // No almacenamos coordenadas GPS de la ubicación actual.
      place: state.lastManualPlace
    }));
  } catch { /* El sitio sigue funcionando aunque el almacenamiento esté bloqueado. */ }
}

function keyOf(place) {
  return place.id ? `id:${place.id}` : `xy:${Number(place.latitude).toFixed(4)},${Number(place.longitude).toFixed(4)}`;
}

function isFavorite(place) { return state.favorites.some((p) => keyOf(p) === keyOf(place)); }
function numberText(value, digits = 0) {
  const n = Number(value);
  return value == null || value === '' || !Number.isFinite(n) ? '—' : n.toLocaleString('es-PE', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
function temp(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const n = state.unit === 'F' ? Number(value) * 9 / 5 + 32 : Number(value);
  return `${numberText(Math.round(n))}°`;
}
function weekday(date) {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('es-PE', { weekday: 'long', timeZone: 'UTC' }).format(d);
}
function formatDay(date, opts) {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', ...opts }).format(d);
}
function upperFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
function clock(dateTime) { return /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(dateTime || '') ? dateTime.slice(11, 16) : '—'; }

function weatherInfo(code, isDay = true) {
  switch (Number(code)) {
    case 0: return { label: 'Despejado', icon: isDay ? 'sun' : 'moon' };
    case 1: return { label: 'Mayormente despejado', icon: isDay ? 'sun' : 'moon' };
    case 2: return { label: 'Parcialmente nublado', icon: 'partly' };
    case 3: return { label: 'Nublado', icon: 'cloud' };
    case 45: case 48: return { label: 'Niebla', icon: 'fog' };
    case 51: case 53: case 55: case 56: case 57: return { label: 'Llovizna', icon: 'rain' };
    case 61: case 63: case 65: case 66: case 67: return { label: 'Lluvia', icon: 'rain' };
    case 71: case 73: case 75: case 77: case 85: case 86: return { label: 'Nieve', icon: 'snow' };
    case 80: case 81: case 82: return { label: 'Chubascos', icon: 'rain' };
    case 95: case 96: case 99: return { label: 'Tormenta', icon: 'storm' };
    default: return { label: 'Condición no disponible', icon: 'cloud' };
  }
}

function showNotice(message, type = 'warning') {
  els.notice.textContent = message;
  els.notice.classList.toggle('notice-info', type === 'info');
  els.notice.hidden = false;
}
function clearNotice() { els.notice.hidden = true; els.notice.textContent = ''; }
function makeIcon(name, className) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (className) svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderUnits() {
  const celsius = state.unit === 'C';
  els.unitC.classList.toggle('is-active', celsius);
  els.unitF.classList.toggle('is-active', !celsius);
  els.unitC.setAttribute('aria-pressed', String(celsius));
  els.unitF.setAttribute('aria-pressed', String(!celsius));
  els.currentUnit.textContent = celsius ? '°C' : '°F';
}
function updateFavoriteButton() {
  const disabled = Boolean(state.place.isGeo);
  const favorite = !disabled && isFavorite(state.place);
  els.favorite.disabled = disabled;
  els.favorite.classList.toggle('is-favorite', favorite);
  els.favorite.setAttribute('aria-pressed', String(favorite));
  els.favorite.title = disabled ? 'Busca una ciudad para guardarla en favoritos' : favorite ? 'Quitar de favoritos' : 'Añadir a favoritos';
  els.favorite.setAttribute('aria-label', els.favorite.title);
}
function renderFavorites() {
  els.favoritesSection.hidden = state.favorites.length === 0;
  els.favoritesList.replaceChildren();
  state.favorites.forEach((place) => {
    const chip = el('div', 'favorite-chip');
    const open = el('button', '', place.name);
    open.type = 'button';
    open.setAttribute('aria-label', `Ver pronóstico de ${place.name}`);
    open.addEventListener('click', () => loadForecast(place));
    const remove = el('button');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Quitar ${place.name} de favoritos`);
    remove.title = `Quitar ${place.name}`;
    remove.append(makeIcon('close'));
    remove.addEventListener('click', () => {
      state.favorites = state.favorites.filter((fav) => keyOf(fav) !== keyOf(place));
      savePreferences(); renderFavorites(); updateFavoriteButton();
    });
    chip.append(open, remove);
    els.favoritesList.append(chip);
  });
}
function toggleFavorite() {
  if (state.place.isGeo) return;
  const place = state.place;
  if (isFavorite(place)) {
    state.favorites = state.favorites.filter((p) => keyOf(p) !== keyOf(place));
  } else if (state.favorites.length >= 6) {
    showNotice('Puedes guardar hasta 6 ciudades. Quita alguna para añadir otra.');
    return;
  } else {
    state.favorites.push(place);
    showNotice(`${place.name} se añadió a tus ciudades guardadas.`, 'info');
  }
  savePreferences(); renderFavorites(); updateFavoriteButton();
}

function renderNow(data, place) {
  const cur = data.current;
  const daily = data.daily;
  const today = daily.time.indexOf(cur.time.slice(0, 10));
  const index = today >= 0 ? today : 0;
  const info = weatherInfo(cur.weather_code, cur.is_day === 1);
  const stateName = place.admin1 && place.admin1.toLocaleLowerCase('es') !== place.name.toLocaleLowerCase('es')
    ? `${place.admin1}, ${place.country}` : place.country;

  els.cityTitle.textContent = place.name;
  els.citySubtitle.textContent = place.isGeo ? 'Pronóstico para tus coordenadas actuales' : (stateName || 'Ciudad seleccionada');
  els.localDate.textContent = `${upperFirst(weekday(cur.time.slice(0, 10)))}, ${formatDay(cur.time.slice(0, 10), { day: 'numeric', month: 'long' })}`;
  els.localTime.textContent = `${clock(cur.time)} h · hora local`;
  els.currentTemp.textContent = temp(cur.temperature_2m).replace('°', '');
  els.currentCondition.textContent = info.label;
  els.currentRange.textContent = `Máx. ${temp(daily.temperature_2m_max[index])}  ·  Mín. ${temp(daily.temperature_2m_min[index])}`;
  els.mainIcon.setAttribute('href', `#i-${info.icon}`);
  els.updatedAt.textContent = `Referencia: ${clock(cur.time)} h, hora local de la ciudad`;
  els.feels.textContent = temp(cur.apparent_temperature);
  els.humidity.textContent = cur.relative_humidity_2m == null ? '—' : `${numberText(cur.relative_humidity_2m)}%`;
  els.wind.textContent = cur.wind_speed_10m == null ? '—' : `${numberText(cur.wind_speed_10m)} km/h`;
  // Aplicar tema visual dinámico según el clima actual
  document.body.dataset.weather = info.icon;

  const hourIndex = data.hourly.time.findIndex((time) => time.slice(0, 13) >= cur.time.slice(0, 13));
  const p = hourIndex >= 0 ? data.hourly.precipitation_probability[hourIndex] : null;
  els.precip.textContent = p == null ? '—' : `${numberText(p)}%`;
  updateFavoriteButton();
}

function renderHourly(data) {
  els.hourly.replaceChildren();
  const h = data.hourly;
  const startingHour = data.current.time.slice(0, 13);
  const first = Math.max(0, h.time.findIndex((time) => time.slice(0, 13) >= startingHour));
  const stop = Math.min(first + 24, h.time.length);
  for (let i = first; i < stop; i += 1) {
    const info = weatherInfo(h.weather_code[i], Number(h.is_day?.[i]) !== 0);
    const card = el('article', `hourly-card${i === first ? ' is-now' : ''}`);
    const when = el('span', 'hourly-time', i === first ? 'Ahora' : clock(h.time[i]));
    const icon = makeIcon(info.icon, 'hourly-icon');
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', info.label);
    const degrees = el('strong', 'hourly-temperature', temp(h.temperature_2m[i]));
    const rain = el('span', 'hourly-rain');
    rain.append(makeIcon('drop'), document.createTextNode(h.precipitation_probability[i] == null ? '—' : `${numberText(h.precipitation_probability[i])}%`));
    card.append(when, icon, degrees, rain);
    card.setAttribute('aria-label', `${i === first ? 'Hora actual' : clock(h.time[i])}, ${info.label}, ${temp(h.temperature_2m[i])}, precipitación ${h.precipitation_probability[i] == null ? 'no disponible' : numberText(h.precipitation_probability[i]) + '%'}`);
    els.hourly.append(card);
  }
}

function renderDaily(data) {
  els.daily.replaceChildren();
  const d = data.daily;
  const today = data.current.time.slice(0, 10);
  const index = d.time.indexOf(today);
  const start = index >= 0 ? index + 1 : 0;
  const end = Math.min(start + 5, d.time.length);
  for (let i = start; i < end; i += 1) {
    const info = weatherInfo(d.weather_code[i]);
    const row = el('article', 'daily-row');
    const date = el('div');
    date.append(el('div', 'day-name', i === start ? 'Mañana' : upperFirst(weekday(d.time[i]))), el('div', 'day-date', formatDay(d.time[i], { day: 'numeric', month: 'short' })));
    const condition = el('div', 'day-condition');
    condition.append(makeIcon(info.icon), el('span', '', info.label));
    const precip = el('div', 'day-rain');
    precip.append(makeIcon('drop'), document.createTextNode(d.precipitation_probability_max[i] == null ? '—' : `${numberText(d.precipitation_probability_max[i])}%`));
    const degrees = el('div', 'day-temp');
    degrees.append(document.createTextNode(temp(d.temperature_2m_max[i])), el('span', '', temp(d.temperature_2m_min[i])));
    row.append(date, condition, precip, degrees);
    row.setAttribute('aria-label', `${upperFirst(weekday(d.time[i]))}: ${info.label}; máxima ${temp(d.temperature_2m_max[i])}; mínima ${temp(d.temperature_2m_min[i])}; probabilidad de precipitación ${d.precipitation_probability_max[i] == null ? 'no disponible' : numberText(d.precipitation_probability_max[i]) + '%'}`);
    els.daily.append(row);
  }
}

function renderAll() {
  renderUnits();
  if (!state.forecast) return;
  renderNow(state.forecast, state.place);
  renderHourly(state.forecast);
  renderDaily(state.forecast);
}

function setLoading(loading) {
  els.weather.setAttribute('aria-busy', String(loading));
  els.weather.classList.toggle('is-loading', loading);
  els.refresh.disabled = loading;
}

async function loadForecast(rawPlace, options = {}) {
  const place = validPlace(rawPlace);
  if (!place) return;
  if (state.weatherRequest) state.weatherRequest.abort();
  const controller = new AbortController();
  state.weatherRequest = controller;
  const requestNumber = ++state.weatherSeq;
  clearNotice(); closeResults();
  els.errorScreen.hidden = true;
  els.weather.hidden = false;
  // Conservamos datos anteriores mientras llegan los nuevos, con opacidad reducida.
  setLoading(true);
  try {
    const params = new URLSearchParams({
      latitude: String(place.latitude), longitude: String(place.longitude),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
      hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
      daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max',
      timezone: 'auto', forecast_days: '7'
    });
    const response = await fetch(`${API.weather}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.error || !data.current?.time || !data.hourly?.time?.length || !data.daily?.time?.length) {
      throw new Error('Datos meteorológicos incompletos');
    }
    if (requestNumber !== state.weatherSeq) return;
    state.place = place;
    if (!place.isGeo) state.lastManualPlace = place;
    state.forecast = data;
    renderAll();
    if (options.persist !== false && !place.isGeo) savePreferences();
    els.errorScreen.hidden = true;
    els.weather.hidden = false;
    els.input.value = '';
  } catch (error) {
    if (error.name === 'AbortError' || requestNumber !== state.weatherSeq) return;
    if (state.forecast) {
      showNotice('No se pudo actualizar el pronóstico. Se mantienen los últimos datos consultados.');
    } else {
      els.weather.hidden = true;
      els.errorScreen.hidden = false;
      els.errorDescription.textContent = 'Comprueba tu conexión a Internet y vuelve a intentarlo. La información se obtiene desde Open-Meteo.';
    }
  } finally {
    if (requestNumber === state.weatherSeq) setLoading(false);
  }
}

function closeResults() {
  els.results.hidden = true;
  els.results.replaceChildren();
  els.input.setAttribute('aria-expanded', 'false');
}
function resultsMessage(message) {
  els.results.replaceChildren(el('div', 'result-message', message));
  els.results.hidden = false;
  els.input.setAttribute('aria-expanded', 'true');
}
function showSuggestions(places) {
  els.results.replaceChildren();
  if (!places.length) { resultsMessage('No encontramos ciudades con ese nombre.'); return; }
  const fragment = document.createDocumentFragment();
  places.forEach((place) => {
    const result = el('button', 'result-item');
    result.type = 'button';
    result.setAttribute('role', 'option');
    result.setAttribute('aria-selected', 'false');
    result.append(makeIcon('pin'));
    const text = el('span');
    text.append(el('span', 'result-name', place.name));
    const details = [place.admin1 && place.admin1 !== place.name ? place.admin1 : '', place.country].filter(Boolean).join(', ');
    text.append(el('span', 'result-subtitle', details));
    result.append(text);
    result.addEventListener('click', () => { closeResults(); els.input.value = ''; loadForecast(place); });
    result.addEventListener('keydown', (event) => {
      const all = Array.from(els.results.querySelectorAll('.result-item'));
      const current = all.indexOf(result);
      if (event.key === 'ArrowDown') { event.preventDefault(); all[(current + 1) % all.length].focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); current === 0 ? els.input.focus() : all[current - 1].focus(); }
      if (event.key === 'Escape') { event.preventDefault(); closeResults(); els.input.focus(); }
    });
    fragment.append(result);
  });
  els.results.append(fragment);
  els.results.hidden = false;
  els.input.setAttribute('aria-expanded', 'true');
}

async function lookupCities(query, { submitted = false } = {}) {
  if (state.searchRequest) state.searchRequest.abort();
  if (query.trim().length < 2) { closeResults(); return; }
  const controller = new AbortController();
  state.searchRequest = controller;
  if (submitted) resultsMessage('Buscando ciudades…');
  try {
    const params = new URLSearchParams({ name: query.trim(), count: '7', language: 'es', format: 'json' });
    const response = await fetch(`${API.cities}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (controller.signal.aborted || els.input.value.trim() !== query.trim()) return;
    state.suggestions = (data.results || []).map(validPlace).filter(Boolean);
    showSuggestions(state.suggestions);
    if (submitted && state.suggestions.length) {
      const normalized = (s) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const exact = state.suggestions.filter((p) => normalized(p.name) === normalized(query));
      if (exact.length === 1) { closeResults(); loadForecast(exact[0]); }
    }
  } catch (error) {
    if (error.name !== 'AbortError') resultsMessage('No pudimos buscar ciudades. Comprueba tu conexión.');
  }
}

function onSearchInput() {
  clearTimeout(state.searchTimer);
  if (state.searchRequest) state.searchRequest.abort();
  const q = els.input.value.trim();
  if (q.length < 2) { closeResults(); return; }
  state.searchTimer = setTimeout(() => lookupCities(q), 320);
}
function onSearchSubmit(event) {
  event.preventDefault();
  clearTimeout(state.searchTimer);
  const term = els.input.value.trim();
  if (term.length < 2) { resultsMessage('Escribe al menos 2 letras para buscar una ciudad.'); els.input.focus(); return; }
  lookupCities(term, { submitted: true });
}

function useMyLocation() {
  clearNotice();
  if (!navigator.geolocation) { showNotice('Tu navegador no admite geolocalización. Puedes buscar una ciudad manualmente.'); return; }
  if (!window.isSecureContext) { showNotice('Para usar tu ubicación, abre la aplicación con HTTPS o localhost. El buscador funciona sin permiso.'); return; }
  els.location.disabled = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      els.location.disabled = false;
      const place = {
        name: 'Mi ubicación', country: `${coords.latitude.toFixed(2)}°, ${coords.longitude.toFixed(2)}°`,
        latitude: coords.latitude, longitude: coords.longitude, isGeo: true
      };
      loadForecast(place, { persist: false });
    },
    (error) => {
      els.location.disabled = false;
      const messages = {
        1: 'No se concedió permiso de ubicación. Puedes buscar tu ciudad manualmente.',
        2: 'No se pudo determinar tu ubicación. Prueba con el buscador.',
        3: 'La solicitud de ubicación tardó demasiado. Inténtalo otra vez.'
      };
      showNotice(messages[error.code] || 'No se pudo usar tu ubicación. Busca una ciudad manualmente.');
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
  );
}

function setUnit(unit) {
  if (state.unit === unit) return;
  state.unit = unit;
  savePreferences(); renderAll();
}

els.form.addEventListener('submit', onSearchSubmit);
els.input.addEventListener('input', onSearchInput);
els.input.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeResults();
  if (event.key === 'ArrowDown' && !els.results.hidden) {
    const first = els.results.querySelector('.result-item');
    if (first) { event.preventDefault(); first.focus(); }
  }
});
document.addEventListener('click', (event) => {
  if (!els.form.contains(event.target) && !els.results.contains(event.target)) closeResults();
});
els.favorite.addEventListener('click', toggleFavorite);
els.location.addEventListener('click', useMyLocation);
els.unitC.addEventListener('click', () => setUnit('C'));
els.unitF.addEventListener('click', () => setUnit('F'));
els.refresh.addEventListener('click', () => loadForecast(state.place, { persist: false }));
els.retry.addEventListener('click', () => loadForecast(state.place, { persist: false }));
$('#footerYear').textContent = new Date().getFullYear();
renderUnits(); renderFavorites(); updateFavoriteButton();
loadForecast(state.place, { persist: false });
