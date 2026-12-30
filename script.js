/* TripWise — Smart Travel Planner
   Built with vanilla JavaScript, DOM APIs, Fetch, async/await and LocalStorage. */

const STORAGE_KEY = 'tripwise-data-v1';
const WEATHER_API = 'https://api.open-meteo.com/v1/forecast';
const GEO_API = 'https://geocoding-api.open-meteo.com/v1/search';
const CURRENCY_API = 'https://api.frankfurter.dev/v2';
const ACTIVITY_CATEGORIES = ['Sightseeing', 'Food', 'Shopping', 'Adventure', 'Transport', 'Hotel', 'Other'];
const BUDGET_CURRENCIES = ['INR', 'EUR', 'USD', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF'];

const state = {
  currentView: 'dashboard', selectedDestination: null,
  trips: [], activeTripId: null, favorites: [], theme: 'light',
  searchTimer: null, searchController: null, searchRequestId: 0,
  weatherController: null, weatherRequestId: 0, destinationSelectionId: 0,
  comparisonController: null, comparisonRequestId: 0,
  lastSearchResults: [], comparison: [],
};
let modalOpener = null;

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function makeId() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; }
function activeTrip() { return state.trips.find(trip => trip.id === state.activeTripId) || null; }
function money(value, currency = 'INR') {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value) || 0); }
  catch { return `${currency} ${Math.round(Number(value) || 0)}`; }
}
function dateLabel(dateString, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!dateString) return 'Date not set';
  const date = new Date(`${dateString}T12:00:00`);
  return Number.isNaN(date.getTime()) ? dateString : new Intl.DateTimeFormat(undefined, options).format(date);
}
function timeLabel(time) {
  if (!time) return '--:--';
  const [hour, minute] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  $('#toast-region').append(toast);
  setTimeout(() => toast.remove(), 3300);
}
function reportAsyncFailure(error) {
  console.error('TripWise action failed:', error);
  showToast('This action could not be completed. Please try again.', 'error');
}
function runAsync(promise) { promise.catch(reportAsyncFailure); }
function setStatus(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('error-text', isError);
}

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function isNonEmptyString(value) { return typeof value === 'string' && value.trim().length > 0; }
function isNumericValue(value) { return typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''); }
function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function isValidTime(value) { return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
function normalizeDestination(value) {
  if (!isRecord(value)) return null;
  const latitude = Number(value.latitude); const longitude = Number(value.longitude);
  const validId = (typeof value.id === 'string' && value.id.trim()) || Number.isFinite(value.id);
  const population = value.population == null ? null : Number(value.population);
  if (!validId || !isNonEmptyString(value.name) || !isNumericValue(value.latitude) || !isNumericValue(value.longitude) ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
      (value.population != null && (!isNumericValue(value.population) || !Number.isFinite(population)))) return null;
  return {
    id: typeof value.id === 'string' ? value.id.trim() : value.id, name: value.name.trim(), admin1: typeof value.admin1 === 'string' ? value.admin1 : '',
    country: typeof value.country === 'string' ? value.country : '', country_code: typeof value.country_code === 'string' ? value.country_code : '',
    latitude, longitude, timezone: typeof value.timezone === 'string' ? value.timezone : '',
    population
  };
}
function normalizeActivity(value) {
  if (!isRecord(value) || !isNonEmptyString(value.id) || !isValidDate(value.date) ||
      !isValidTime(value.startTime) || !isValidTime(value.endTime) || value.endTime <= value.startTime ||
      !isNonEmptyString(value.title) || !isNonEmptyString(value.location)) return null;
  const cost = value.cost == null || value.cost === '' ? 0 : Number(value.cost);
  if ((value.cost != null && value.cost !== '' && !isNumericValue(value.cost)) || !Number.isFinite(cost) || cost < 0) return null;
  return {
    id: value.id.trim(), date: value.date, startTime: value.startTime, endTime: value.endTime,
    title: value.title.trim(), location: value.location.trim(),
    category: ACTIVITY_CATEGORIES.includes(value.category) ? value.category : 'Other',
    cost, notes: typeof value.notes === 'string' ? value.notes : ''
  };
}
function normalizeTrip(value) {
  if (!isRecord(value) || !isNonEmptyString(value.id)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const startDate = isValidDate(value.startDate) ? value.startDate : today;
  const endDate = isValidDate(value.endDate) && value.endDate >= startDate ? value.endDate : startDate;
  const budget = value.budget == null || value.budget === '' ? 0 : Number(value.budget);
  const destination = value.destination == null ? null : normalizeDestination(value.destination);
  const validBudget = (value.budget == null || value.budget === '' || isNumericValue(value.budget)) && Number.isFinite(budget) && budget >= 0;
  return {
    id: value.id.trim(), name: isNonEmptyString(value.name) ? value.name.trim() : 'Untitled trip',
    destination, startDate, endDate, budget: validBudget ? budget : 0,
    budgetCurrency: BUDGET_CURRENCIES.includes(value.budgetCurrency) ? value.budgetCurrency : 'INR',
    activities: [], notes: typeof value.notes === 'string' ? value.notes : '',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString()
  };
}

// LocalStorage: only user-created trip data and preferences are persisted.
function loadStoredData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) throw new Error('Stored data has an invalid format.');
    let skipped = 0;
    state.trips = [];
    const tripIds = new Set();
    if (parsed.trips != null && !Array.isArray(parsed.trips)) skipped++;
    for (const storedTrip of Array.isArray(parsed.trips) ? parsed.trips : []) {
      const trip = normalizeTrip(storedTrip);
      if (!trip) { skipped++; continue; }
      if (tripIds.has(trip.id)) { skipped++; continue; }
      tripIds.add(trip.id);
      if (!Array.isArray(storedTrip.activities)) skipped++;
      const activityIds = new Set();
      for (const storedActivity of Array.isArray(storedTrip.activities) ? storedTrip.activities : []) {
        const activity = normalizeActivity(storedActivity);
        if (activity && !activityIds.has(activity.id)) { activityIds.add(activity.id); trip.activities.push(activity); }
        else skipped++;
      }
      if (storedTrip.destination != null && !trip.destination) skipped++;
      state.trips.push(trip);
    }
    state.favorites = [];
    const favoriteIds = new Set();
    if (parsed.favorites != null && !Array.isArray(parsed.favorites)) skipped++;
    for (const storedFavorite of Array.isArray(parsed.favorites) ? parsed.favorites : []) {
      const favorite = normalizeDestination(storedFavorite);
      if (favorite && !favoriteIds.has(favorite.id)) { favoriteIds.add(favorite.id); state.favorites.push(favorite); }
      else skipped++;
    }
    state.theme = parsed.theme === 'dark' ? 'dark' : 'light';
    state.activeTripId = typeof parsed.activeTripId === 'string' ? parsed.activeTripId : null;
    if (!state.trips.some(trip => trip.id === state.activeTripId)) state.activeTripId = state.trips[0]?.id || null;
    const trip = activeTrip();
    if (trip?.destination) state.selectedDestination = trip.destination;
    if (skipped) showToast(`${skipped} invalid saved item${skipped === 1 ? ' was' : 's were'} skipped.`, 'error');
  } catch (error) {
    console.warn('TripWise could not read saved data:', error);
    state.trips = []; state.favorites = []; state.activeTripId = null;
    state.selectedDestination = null; state.theme = 'light';
    showToast('Saved data was unreadable, so a fresh workspace was opened.', 'error');
  }
}
function saveStoredData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ trips: state.trips, favorites: state.favorites, theme: state.theme, activeTripId: state.activeTripId }));
    return true;
  } catch (error) {
    console.error('Could not save TripWise data:', error);
    showToast('Changes could not be saved to this browser. Check your storage settings and try again.', 'error');
    return false;
  }
}

// Navigation swaps views without reloading the page.
function navigate(view) {
  const target = $(`#${view}-view`);
  if (!target) return;
  state.currentView = view;
  $$('.view').forEach(section => section.classList.toggle('active-view', section === target));
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $('#main-content').focus({ preventScroll: true });
  if (view === 'saved') renderSavedTrips();
  if (view === 'itinerary') renderItinerary();
  if (view === 'settings') updateSettingsView();
}

// API helper: check HTTP status before trying to parse JSON.
async function fetchJSON(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Request failed (${response.status}). Please try again.`);
  return response.json();
}
async function searchDestinations(query, signal) {
  const url = `${GEO_API}?name=${encodeURIComponent(query)}&count=8&language=en&format=json`;
  const data = await fetchJSON(url, { signal });
  return Array.isArray(data?.results) ? data.results.map(normalizeDestination).filter(Boolean) : [];
}

function renderSearchResults(results, container, mode = 'header') {
  container.replaceChildren();
  if (!results.length) {
    container.innerHTML = '<div class="empty-state"><span>⌕</span><strong>No destinations found</strong><p>Try another city name or check the spelling.</p></div>';
    if (mode === 'header') container.hidden = false;
    return;
  }
  results.forEach((place, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = mode === 'header' ? 'search-result-item' : 'explore-result-card';
    button.dataset.resultIndex = String(index);
    button.innerHTML = `<span><strong>${escapeHTML(place.name)}</strong><small>${escapeHTML([place.admin1, place.country].filter(Boolean).join(', '))}</small></span><span class="result-arrow">↗</span>`;
    container.append(button);
  });
  if (mode === 'header') container.hidden = false;
}

function cancelSearchRequest() {
  state.searchRequestId++;
  state.searchController?.abort();
  state.searchController = null;
}
async function performSearch(query, mode = 'header') {
  cancelSearchRequest();
  const requestId = state.searchRequestId;
  const container = mode === 'header' ? $('#search-results') : $('#explore-results');
  const cleanQuery = query.trim();
  if (cleanQuery.length < 2) {
    state.lastSearchResults = [];
    if (mode === 'header') container.hidden = true;
    else container.innerHTML = '<div class="empty-state"><span>⌕</span><strong>Enter at least two characters</strong><p>Search for a city to see matching destinations.</p></div>';
    return;
  }
  const controller = new AbortController();
  state.searchController = controller;
  state.lastSearchResults = [];
  if (mode === 'header') {
    container.hidden = false;
    container.innerHTML = '<div class="loading-card"><span class="spinner"></span> Searching destinations...</div>';
  } else {
    container.innerHTML = '<div class="loading-card"><span class="spinner"></span> Searching destinations...</div>';
  }
  try {
    const results = await searchDestinations(cleanQuery, controller.signal);
    if (controller.signal.aborted || requestId !== state.searchRequestId) return;
    state.lastSearchResults = results;
    renderSearchResults(results, container, mode);
  } catch (error) {
    if (controller.signal.aborted || requestId !== state.searchRequestId || error.name === 'AbortError') return;
    container.innerHTML = `<div class="inline-error">${escapeHTML(error.message)} <button class="text-button" data-retry-search="${escapeHTML(cleanQuery)}">Retry</button></div>`;
    if (mode === 'header') container.hidden = false;
  } finally {
    if (state.searchController === controller) state.searchController = null;
  }
}
function scheduleSearch(query) {
  clearTimeout(state.searchTimer);
  cancelSearchRequest();
  state.lastSearchResults = [];
  $('#search-results').replaceChildren();
  if (query.trim().length < 2) {
    $('#search-results').hidden = true;
    return;
  }
  $('#search-results').hidden = true;
  state.searchTimer = setTimeout(() => runAsync(performSearch(query, 'header')), 400);
}

function getWeatherDescription(code) {
  const descriptions = { 0: ['Clear sky', '☀'], 1: ['Mainly clear', '🌤'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁'], 45: ['Foggy', '🌫'], 48: ['Rime fog', '🌫'], 51: ['Light drizzle', '🌦'], 53: ['Drizzle', '🌦'], 55: ['Heavy drizzle', '🌧'], 56: ['Freezing drizzle', '🌧'], 57: ['Freezing drizzle', '🌧'], 61: ['Light rain', '🌦'], 63: ['Rain', '🌧'], 65: ['Heavy rain', '🌧'], 66: ['Freezing rain', '🌧'], 67: ['Heavy freezing rain', '🌧'], 71: ['Light snow', '🌨'], 73: ['Snow', '❄'], 75: ['Heavy snow', '❄'], 77: ['Snow grains', '❄'], 80: ['Rain showers', '🌦'], 81: ['Rain showers', '🌧'], 82: ['Heavy showers', '⛈'], 85: ['Snow showers', '🌨'], 86: ['Heavy snow showers', '🌨'], 95: ['Thunderstorm', '⛈'], 96: ['Thunderstorm with hail', '⛈'], 99: ['Severe thunderstorm', '⛈'] };
  return descriptions[code] || ['Weather unavailable', '🌡'];
}
function getDestinationCurrency(place) {
  const country = (place.country_code || '').toUpperCase();
  const map = { FR:'EUR', DE:'EUR', IT:'EUR', ES:'EUR', NL:'EUR', PT:'EUR', BE:'EUR', AT:'EUR', FI:'EUR', IE:'EUR', GR:'EUR', US:'USD', GB:'GBP', JP:'JPY', IN:'INR', AU:'AUD', CA:'CAD', SG:'SGD', CH:'CHF', NZ:'NZD', CN:'CNY', AE:'AED', TH:'THB', KR:'KRW', ID:'IDR', MY:'MYR', BR:'BRL', MX:'MXN', ZA:'ZAR', TR:'TRY', SE:'SEK', NO:'NOK', DK:'DKK', PL:'PLN', CZ:'CZK' };
  return map[country] || 'EUR';
}
function formatLocalTime(timezone) {
  if (!timezone) return 'Local time unavailable';
  try { return new Intl.DateTimeFormat([], { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date()); }
  catch { return 'Local time unavailable'; }
}

async function loadWeather(place) {
  state.weatherController?.abort();
  const controller = new AbortController();
  state.weatherController = controller;
  const requestId = ++state.weatherRequestId;
  $('#weather-loading').hidden = false;
  $('#weather-content').hidden = true;
  $('#weather-error').hidden = true;
  $('#forecast-loading').hidden = false;
  $('#forecast-grid').replaceChildren();
  const params = new URLSearchParams({ latitude: place.latitude, longitude: place.longitude, current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset', forecast_days: '7', timezone: place.timezone || 'auto' });
  try {
    const data = await fetchJSON(`${WEATHER_API}?${params}`, { signal: controller.signal });
    if (requestId !== state.weatherRequestId || controller.signal.aborted) return;
    if (!isRecord(data) || !isRecord(data.current) || !isRecord(data.daily) || !Array.isArray(data.daily.time)) {
      throw new Error('The weather service returned incomplete data.');
    }
    renderWeather(data, place);
  } catch (error) {
    if (controller.signal.aborted || requestId !== state.weatherRequestId || error.name === 'AbortError') return;
    $('#weather-error').hidden = false;
    $('#weather-error').innerHTML = `${escapeHTML(error.message)} <button class="text-button" id="retry-weather-button">Retry</button>`;
    $('#forecast-grid').innerHTML = '<div class="empty-state"><strong>Forecast unavailable</strong><p>Try refreshing the destination data.</p></div>';
  } finally {
    if (requestId === state.weatherRequestId) {
      $('#weather-loading').hidden = true;
      $('#forecast-loading').hidden = true;
      if (state.weatherController === controller) state.weatherController = null;
    }
  }
}
function renderWeather(data, place) {
  const current = data.current || {};
  const daily = data.daily || {};
  const [description, icon] = getWeatherDescription(current.weather_code);
  $('#weather-description').textContent = description;
  $('#weather-date').textContent = dateLabel(current.time?.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'short' });
  $('#weather-icon').textContent = icon;
  $('#current-temperature').textContent = Math.round(current.temperature_2m ?? 0);
  $('#feels-like').textContent = `Feels like ${Math.round(current.apparent_temperature ?? current.temperature_2m ?? 0)}°C`;
  $('#weather-location').textContent = `${place.name}, ${place.country || ''}`;
  $('#humidity-value').textContent = `${current.relative_humidity_2m ?? '—'}%`;
  $('#wind-value').textContent = `${Math.round(current.wind_speed_10m ?? 0)} km/h`;
  $('#rain-value').textContent = `${daily.precipitation_probability_max?.[0] ?? 0}%`;
  const sunrise = daily.sunrise?.[0]?.slice(11, 16);
  const sunset = daily.sunset?.[0]?.slice(11, 16);
  $('#sun-value').textContent = sunrise && sunset ? `${timeLabel(sunrise)} / ${timeLabel(sunset)}` : '—';
  $('#weather-content').hidden = false;
  const grid = $('#forecast-grid'); grid.replaceChildren();
  (daily.time || []).forEach((day, index) => {
    const [label, symbol] = getWeatherDescription(daily.weather_code?.[index]);
    const card = document.createElement('article'); card.className = 'forecast-card';
    card.innerHTML = `<div class="forecast-day">${escapeHTML(dateLabel(day, { weekday: 'short' }))}</div><div class="forecast-icon">${symbol}</div><div class="forecast-condition">${escapeHTML(label)}</div><div class="forecast-temp">${Math.round(daily.temperature_2m_max?.[index] ?? 0)}° <span class="muted">${Math.round(daily.temperature_2m_min?.[index] ?? 0)}°</span></div><div class="forecast-rain">☂ ${escapeHTML(daily.precipitation_probability_max?.[index] ?? 0)}% rain</div>`;
    grid.append(card);
  });
}

function updateFavoriteButton(place = state.selectedDestination) {
  const isFavorite = Boolean(place && state.favorites.some(item => item.id === place.id));
  const button = $('#favorite-button');
  button.textContent = isFavorite ? '♥' : '♡';
  button.setAttribute('aria-pressed', String(isFavorite));
  button.setAttribute('aria-label', place
    ? `${isFavorite ? 'Remove' : 'Add'} ${place.name} ${isFavorite ? 'from' : 'to'} favourites`
    : 'Add destination to favourites');
}
function clearDestinationView() {
  state.destinationSelectionId++;
  state.weatherRequestId++;
  state.weatherController?.abort();
  state.weatherController = null;
  state.selectedDestination = null;
  $('#weather-loading').hidden = true;
  $('#weather-content').hidden = true;
  $('#weather-error').hidden = true;
  $('#forecast-loading').hidden = true;
  $('#forecast-grid').replaceChildren();
  $('#destination-dashboard').hidden = true;
  $('#welcome-panel').hidden = false;
  $('#header-local-time').textContent = 'Select a destination';
  updateFavoriteButton(null);
}
async function selectDestination(place, { persist = true } = {}) {
  const previousDestination = state.selectedDestination;
  const trip = activeTrip();
  const previousTripDestination = trip?.destination;
  state.selectedDestination = { ...place };
  if (trip) trip.destination = state.selectedDestination;
  if (persist && !saveStoredData()) {
    state.selectedDestination = previousDestination;
    if (trip) trip.destination = previousTripDestination;
    return false;
  }
  const selectionId = ++state.destinationSelectionId;
  $('#search-results').hidden = true;
  $('#destination-dashboard').hidden = false;
  $('#welcome-panel').hidden = true;
  $('#destination-title').textContent = place.name;
  $('#destination-meta').textContent = [place.admin1, place.country].filter(Boolean).join(', ');
  $('#destination-timezone').textContent = place.timezone || 'Timezone unavailable';
  $('#destination-clock').textContent = formatLocalTime(place.timezone);
  $('#header-local-time').textContent = `${place.name} · ${formatLocalTime(place.timezone)}`;
  updateFavoriteButton(place);
  $('#destination-facts').innerHTML = `<span class="fact-chip">⌖ ${Number(place.latitude).toFixed(2)}, ${Number(place.longitude).toFixed(2)}</span><span class="fact-chip">◷ ${escapeHTML(place.timezone || 'Timezone unavailable')}</span><span class="fact-chip">◎ Population ${place.population ? Number(place.population).toLocaleString() : 'Not available'}</span><span class="fact-chip">¤ Local currency: ${getDestinationCurrency(place)}</span>`;
  navigate('dashboard');
  await loadWeather(place);
  // Set the destination's likely local currency as the converter target.
  if (selectionId === state.destinationSelectionId) {
    const currency = getDestinationCurrency(place);
    if ($(`#currency-to option[value="${currency}"]`)) $('#currency-to').value = currency;
  }
  return true;
}

async function convertCurrency(event) {
  event?.preventDefault();
  const amount = Number($('#currency-amount').value);
  const from = $('#currency-from').value; const to = $('#currency-to').value;
  const button = $('#convert-button'); const result = $('#currency-result');
  if (!Number.isFinite(amount) || amount <= 0) { result.innerHTML = '<span class="inline-error">Enter an amount greater than zero.</span>'; return; }
  if (!from || !to || from === to) { result.innerHTML = '<span class="inline-error">Choose two different currencies.</span>'; return; }
  button.disabled = true; button.textContent = 'Converting...';
  result.innerHTML = '<span class="muted small">Fetching the latest exchange rate...</span>';
  try {
    const data = await fetchJSON(`${CURRENCY_API}/rate/${encodeURIComponent(from)}/${encodeURIComponent(to)}`);
    const rate = Number(data.rate);
    if (!Number.isFinite(rate)) throw new Error('The exchange rate was not available.');
    result.innerHTML = `<div class="conversion-value">${escapeHTML(money(amount * rate, to))}</div><div class="conversion-meta">1 ${from} = ${rate.toFixed(4)} ${to} · Rate date: ${escapeHTML(data.date || 'Latest available')}</div>`;
  } catch (error) {
    result.innerHTML = `<span class="inline-error">${escapeHTML(error.message)} <button class="text-button" id="retry-conversion">Retry</button></span>`;
  } finally { button.disabled = false; button.innerHTML = 'Convert currency <span>→</span>'; }
}

function ensureDraftTrip() {
  let trip = activeTrip();
  if (!trip) {
    const today = new Date().toISOString().slice(0, 10);
    trip = { id: makeId(), name: state.selectedDestination ? `${state.selectedDestination.name} getaway` : 'My travel plan', destination: state.selectedDestination, startDate: today, endDate: today, budget: 0, budgetCurrency: 'INR', activities: [], notes: '', createdAt: new Date().toISOString() };
    state.trips.unshift(trip); state.activeTripId = trip.id; saveStoredData();
  }
  return trip;
}
function openModal(content) {
  modalOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  $('#modal-content').innerHTML = content;
  $('#modal-backdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  const firstInput = $('#modal-content input');
  if (firstInput) setTimeout(() => { if (!$('#modal-backdrop').hidden && firstInput.isConnected) firstInput.focus(); }, 30);
  else $('#modal-close').focus();
}
function closeModal() {
  const opener = modalOpener;
  modalOpener = null;
  $('#modal-backdrop').hidden = true;
  document.body.style.overflow = '';
  $('#modal-content').replaceChildren();
  if (opener?.isConnected) opener.focus();
}
function handleModalKeydown(event) {
  const backdrop = $('#modal-backdrop');
  if (backdrop.hidden) return;
  if (event.key === 'Escape') { closeModal(); return; }
  if (event.key !== 'Tab') return;
  const modal = $('#modal');
  const focusable = $$('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])', modal)
    .filter(element => element.getClientRects().length > 0);
  if (!focusable.length) { event.preventDefault(); modal.focus(); return; }
  const first = focusable[0]; const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
    event.preventDefault(); last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
    event.preventDefault(); first.focus();
  }
}
function openActivityModal(activity = null) {
  const trip = ensureDraftTrip();
  const item = activity || { date: trip.startDate || new Date().toISOString().slice(0, 10), startTime: '09:00', endTime: '10:00', title: '', location: state.selectedDestination?.name || '', category: 'Sightseeing', cost: 0, notes: '' };
  openModal(`<h2 id="modal-title">${activity ? 'Edit activity' : 'Add an activity'}</h2><p class="modal-intro">Add the details and we'll keep your day organised.</p><form id="activity-form" class="modal-form" data-activity-id="${activity ? escapeHTML(activity.id) : ''}"><label>Activity title *<input name="title" maxlength="90" required value="${escapeHTML(item.title)}" placeholder="Visit the Eiffel Tower"></label><div class="form-grid"><label>Date *<input name="date" type="date" required value="${escapeHTML(item.date)}"></label><label>Category<select name="category">${ACTIVITY_CATEGORIES.map(cat => `<option ${item.category === cat ? 'selected' : ''}>${cat}</option>`).join('')}</select></label><label>Start time *<input name="startTime" type="time" required value="${escapeHTML(item.startTime)}"></label><label>End time *<input name="endTime" type="time" required value="${escapeHTML(item.endTime)}"></label><label>Location *<input name="location" required value="${escapeHTML(item.location)}" placeholder="City or venue"></label><label>Estimated cost (${escapeHTML(trip.budgetCurrency || 'INR')})<input name="cost" type="number" min="0" step="0.01" value="${Number(item.cost) || 0}"></label></div><label>Notes<textarea name="notes" maxlength="500" placeholder="Booking details, reminders...">${escapeHTML(item.notes || '')}</textarea></label><div id="activity-form-error" class="form-error" role="alert"></div><div class="modal-actions"><button type="button" class="button button-outline" id="cancel-modal">Cancel</button><button type="submit" class="button button-primary">${activity ? 'Save changes' : 'Add activity'}</button></div></form>`);
}
function detectOverlap(candidate, activities, editingId = null) {
  const start = candidate.startTime; const end = candidate.endTime;
  return activities.find(item => item.id !== editingId && item.date === candidate.date && start < item.endTime && end > item.startTime);
}
function saveActivity(event, form) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form).entries());
  const errorBox = $('#activity-form-error');
  const cost = Number(values.cost || 0);
  if (!values.title.trim() || !values.date || !values.startTime || !values.endTime || !values.location.trim()) { errorBox.textContent = 'Please complete all required fields.'; return; }
  if (values.endTime <= values.startTime) { errorBox.textContent = 'End time must be later than start time.'; return; }
  if (!Number.isFinite(cost) || cost < 0) { errorBox.textContent = 'Estimated cost cannot be negative.'; return; }
  const trip = ensureDraftTrip();
  const editingId = form.dataset.activityId || null;
  const candidate = { id: editingId || makeId(), date: values.date, startTime: values.startTime, endTime: values.endTime, title: values.title.trim(), location: values.location.trim(), category: values.category, cost, notes: values.notes.trim() };
  const overlap = detectOverlap(candidate, trip.activities, editingId);
  if (overlap && !window.confirm(`This overlaps with “${overlap.title}” (${timeLabel(overlap.startTime)}–${timeLabel(overlap.endTime)}). Save anyway?`)) return;
  const previousActivities = trip.activities;
  if (editingId) trip.activities = trip.activities.map(item => item.id === editingId ? candidate : item);
  else trip.activities = [...trip.activities, candidate];
  if (!saveStoredData()) {
    trip.activities = previousActivities;
    return;
  }
  form.reset(); closeModal(); renderItinerary(); renderBudget();
  showToast(editingId ? 'Activity updated.' : 'Activity added.');
}
function deleteActivity(id) {
  const trip = activeTrip(); if (!trip) return;
  const item = trip.activities.find(activity => activity.id === id);
  if (!item || !window.confirm(`Delete “${item.title}” from your itinerary?`)) return;
  const previousActivities = trip.activities;
  trip.activities = trip.activities.filter(activity => activity.id !== id);
  if (!saveStoredData()) {
    trip.activities = previousActivities;
    return;
  }
  renderItinerary(); renderBudget(); showToast('Activity deleted.');
}
function getFilteredActivities(dateValue, categoryValue) {
  const trip = activeTrip(); if (!trip) return [];
  return trip.activities.filter(item => (!dateValue || item.date === dateValue) && (categoryValue === 'all' || !categoryValue || item.category === categoryValue)).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}
function renderActivityGroups(container, dateValue = '', categoryValue = 'all') {
  container.replaceChildren();
  const activities = getFilteredActivities(dateValue, categoryValue);
  if (!activities.length) {
    container.innerHTML = '<div class="empty-state"><span>✈</span><strong>No activities planned yet</strong><p>Add an activity or adjust your filters.</p></div>';
    return;
  }
  const groups = activities.reduce((result, item) => { (result[item.date] ||= []).push(item); return result; }, {});
  Object.entries(groups).forEach(([date, items]) => {
    const group = document.createElement('section'); group.className = 'day-group';
    const total = items.reduce((sum, item) => sum + Number(item.cost || 0), 0);
    group.innerHTML = `<div class="day-group-heading"><span>${escapeHTML(dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${items.length} ${items.length === 1 ? 'activity' : 'activities'}</span><span>${escapeHTML(money(total, activeTrip()?.budgetCurrency || 'INR'))}</span></div>`;
    items.forEach(item => {
      const conflict = detectOverlap(item, items, item.id);
      const card = document.createElement('article'); card.className = 'activity-card'; card.dataset.activityId = item.id;
      card.innerHTML = `<div class="activity-time">${escapeHTML(timeLabel(item.startTime))}<br><span class="muted">${escapeHTML(timeLabel(item.endTime))}</span></div><div><div class="activity-title">${escapeHTML(item.title)} <span class="category-tag">${escapeHTML(item.category)}</span></div><div class="activity-meta">⌖ ${escapeHTML(item.location)}</div>${item.notes ? `<div class="activity-meta">${escapeHTML(item.notes)}</div>` : ''}${conflict ? `<div class="conflict-note">⚠ Overlaps with ${escapeHTML(conflict.title)}</div>` : ''}<div class="activity-actions"><button class="mini-button" data-action="edit-activity" data-id="${escapeHTML(item.id)}">Edit</button><button class="mini-button" data-action="delete-activity" data-id="${escapeHTML(item.id)}">Delete</button></div></div><div class="activity-cost">${escapeHTML(money(item.cost, activeTrip()?.budgetCurrency || 'INR'))}</div>`;
      group.append(card);
    });
    container.append(group);
  });
}
function renderItinerary() {
  const date = $('#itinerary-date-filter')?.value || '';
  const category = $('#itinerary-category-filter')?.value || 'all';
  renderActivityGroups($('#itinerary-list'), date, category);
  const fullDate = $('#full-date-filter')?.value || '';
  const fullCategory = $('#full-category-filter')?.value || 'all';
  renderActivityGroups($('#full-itinerary-list'), fullDate, fullCategory);
}

function renderBudget() {
  const trip = activeTrip();
  if (!trip) return;
  const budget = Number(trip.budget) || 0;
  const spent = trip.activities.reduce((sum, item) => sum + Number(item.cost || 0), 0);
  const remaining = budget - spent;
  const percent = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  const days = trip.startDate && trip.endDate ? Math.max(1, Math.round((new Date(`${trip.endDate}T12:00:00`) - new Date(`${trip.startDate}T12:00:00`)) / 86400000) + 1) : 1;
  $('#budget-total').textContent = money(budget, trip.budgetCurrency || 'INR');
  $('#budget-spent').textContent = money(spent, trip.budgetCurrency || 'INR');
  $('#budget-remaining').textContent = money(remaining, trip.budgetCurrency || 'INR');
  $('#budget-daily').textContent = money(spent / days, trip.budgetCurrency || 'INR');
  $('#budget-percent').textContent = `${percent}% used`;
  $('#budget-progress').style.width = `${Math.min(percent, 100)}%`;
  $('#budget-progress').style.background = percent > 100 ? 'var(--red)' : 'var(--green)';
  const categories = trip.activities.reduce((result, item) => { result[item.category] = (result[item.category] || 0) + Number(item.cost || 0); return result; }, {});
  const entries = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  $('#budget-breakdown').innerHTML = entries.length ? entries.map(([name, value]) => `<div class="breakdown-row"><span>${escapeHTML(name)}</span><div class="breakdown-bar"><span style="width:${spent ? value / spent * 100 : 0}%"></span></div><strong>${escapeHTML(money(value, trip.budgetCurrency || 'INR'))}</strong></div>`).join('') : '<p class="muted small">Add activities with costs to see your spending breakdown.</p>';
}
function openBudgetModal() {
  const trip = ensureDraftTrip();
  openModal(`<h2 id="modal-title">Set your trip budget</h2><p class="modal-intro">Choose a budget and the currency you'll use to track expenses.</p><form id="budget-form" class="modal-form"><label>Total budget<input name="budget" type="number" min="0" step="0.01" required value="${Number(trip.budget) || ''}" placeholder="e.g. 100000"></label><label>Budget currency<select name="currency">${BUDGET_CURRENCIES.map(code => `<option ${trip.budgetCurrency === code ? 'selected' : ''}>${code}</option>`).join('')}</select></label><div id="budget-form-error" class="form-error"></div><div class="modal-actions"><button type="button" class="button button-outline" id="cancel-modal">Cancel</button><button class="button button-primary" type="submit">Save budget</button></div></form>`);
}
function saveBudget(event, form) {
  event.preventDefault(); const data = new FormData(form); const amount = Number(data.get('budget'));
  if (!Number.isFinite(amount) || amount < 0) { $('#budget-form-error').textContent = 'Enter a valid non-negative budget.'; return; }
  const trip = ensureDraftTrip();
  const previousBudget = trip.budget; const previousCurrency = trip.budgetCurrency;
  trip.budget = amount; trip.budgetCurrency = data.get('currency');
  if (!saveStoredData()) {
    trip.budget = previousBudget; trip.budgetCurrency = previousCurrency;
    return;
  }
  closeModal(); renderBudget(); renderItinerary(); showToast('Trip budget saved.');
}

function openTripModal(trip = null) {
  const item = trip || { name: state.selectedDestination ? `${state.selectedDestination.name} getaway` : '', startDate: new Date().toISOString().slice(0, 10), endDate: new Date().toISOString().slice(0, 10), budget: 0, budgetCurrency: 'INR', notes: '' };
  openModal(`<h2 id="modal-title">${trip ? 'Edit trip details' : 'Save a trip'}</h2><p class="modal-intro">Give your plan a name and set the dates. You can add activities afterwards.</p><form id="trip-form" class="modal-form" data-trip-id="${trip ? escapeHTML(trip.id) : ''}"><label>Trip name *<input name="name" required maxlength="70" value="${escapeHTML(item.name)}" placeholder="Summer in Paris"></label><div class="form-grid"><label>Start date *<input type="date" name="startDate" required value="${escapeHTML(item.startDate)}"></label><label>End date *<input type="date" name="endDate" required value="${escapeHTML(item.endDate)}"></label><label>Budget<input type="number" min="0" step="0.01" name="budget" value="${Number(item.budget) || 0}"></label><label>Currency<select name="budgetCurrency">${BUDGET_CURRENCIES.map(code => `<option ${item.budgetCurrency === code ? 'selected' : ''}>${code}</option>`).join('')}</select></label></div><label>Trip notes<textarea name="notes" maxlength="700">${escapeHTML(item.notes || '')}</textarea></label><div id="trip-form-error" class="form-error"></div><div class="modal-actions"><button type="button" class="button button-outline" id="cancel-modal">Cancel</button><button type="submit" class="button button-primary">${trip ? 'Save changes' : 'Save trip'}</button></div></form>`);
}
function saveTrip(event, form) {
  event.preventDefault(); const data = Object.fromEntries(new FormData(form).entries());
  if (!data.name.trim() || !data.startDate || !data.endDate) { $('#trip-form-error').textContent = 'Trip name and both dates are required.'; return; }
  if (data.endDate < data.startDate) { $('#trip-form-error').textContent = 'End date cannot be before the start date.'; return; }
  const id = form.dataset.tripId;
  const previousTrips = state.trips;
  const previousActiveTripId = state.activeTripId;
  let editedTrip = null;
  let previousTrip = null;
  if (id) {
    editedTrip = state.trips.find(item => item.id === id); if (!editedTrip) return;
    previousTrip = { ...editedTrip };
    Object.assign(editedTrip, { name: data.name.trim(), startDate: data.startDate, endDate: data.endDate, budget: Number(data.budget) || 0, budgetCurrency: data.budgetCurrency, notes: data.notes.trim() });
  } else {
    const trip = { id: makeId(), name: data.name.trim(), destination: state.selectedDestination, startDate: data.startDate, endDate: data.endDate, budget: Number(data.budget) || 0, budgetCurrency: data.budgetCurrency, activities: [], notes: data.notes.trim(), createdAt: new Date().toISOString() };
    state.trips.unshift(trip); state.activeTripId = trip.id;
  }
  if (!saveStoredData()) {
    if (editedTrip) Object.assign(editedTrip, previousTrip);
    else {
      state.trips = previousTrips;
      state.activeTripId = previousActiveTripId;
    }
    return;
  }
  closeModal(); renderSavedTrips(); renderBudget(); renderItinerary(); updateSavedCount(); showToast(id ? 'Trip details updated.' : 'Trip saved successfully.');
}
async function openTrip(id) {
  const trip = state.trips.find(item => item.id === id); if (!trip) return;
  const previousActiveTripId = state.activeTripId;
  const previousDestination = state.selectedDestination;
  state.activeTripId = id; state.selectedDestination = trip.destination || null;
  if (!saveStoredData()) {
    state.activeTripId = previousActiveTripId;
    state.selectedDestination = previousDestination;
    return;
  }
  if (trip.destination) await selectDestination(trip.destination, { persist: false });
  else { clearDestinationView(); navigate('dashboard'); }
  if (state.activeTripId !== id) return;
  renderItinerary(); renderBudget(); showToast(`Opened ${trip.name}.`);
}
async function deleteTrip(id) {
  const trip = state.trips.find(item => item.id === id); if (!trip || !window.confirm(`Delete the trip “${trip.name}”? This cannot be undone.`)) return;
  const wasActiveTrip = state.activeTripId === id;
  const previousTrips = state.trips;
  const previousActiveTripId = state.activeTripId;
  const previousDestination = state.selectedDestination;
  state.trips = state.trips.filter(item => item.id !== id);
  if (state.activeTripId === id) { state.activeTripId = state.trips[0]?.id || null; state.selectedDestination = activeTrip()?.destination || null; }
  if (!saveStoredData()) {
    state.trips = previousTrips;
    state.activeTripId = previousActiveTripId;
    state.selectedDestination = previousDestination;
    return;
  }
  renderSavedTrips(); updateSavedCount();
  if (wasActiveTrip) {
    const fallbackTrip = activeTrip();
    if (fallbackTrip?.destination) await selectDestination(fallbackTrip.destination, { persist: false });
    else { clearDestinationView(); navigate('dashboard'); }
  } else if (!activeTrip()) {
    clearDestinationView();
  }
  renderBudget(); renderItinerary(); showToast('Trip deleted.');
}
function duplicateTrip(id) {
  const original = state.trips.find(item => item.id === id); if (!original) return;
  const copy = JSON.parse(JSON.stringify(original)); copy.id = makeId(); copy.name = `${original.name} (copy)`; copy.createdAt = new Date().toISOString(); copy.activities = copy.activities.map(activity => ({ ...activity, id: makeId() }));
  const previousTrips = state.trips;
  state.trips = [copy, ...state.trips];
  if (!saveStoredData()) {
    state.trips = previousTrips;
    return;
  }
  renderSavedTrips(); updateSavedCount(); showToast('Trip duplicated.');
}
function renderSavedTrips() {
  const grid = $('#saved-trips-grid'); if (!grid) return;
  grid.replaceChildren();
  if (!state.trips.length) { grid.innerHTML = '<div class="empty-state"><span>▣</span><strong>No saved trips yet</strong><p>Search for a destination and save your first trip.</p></div>'; return; }
  state.trips.forEach(trip => {
    const card = document.createElement('article'); card.className = 'trip-card';
    const activityCount = trip.activities.length;
    card.innerHTML = `<div class="trip-art">${trip.destination ? '✈' : '✦'}</div><h3>${escapeHTML(trip.name)}</h3><p>${escapeHTML(trip.destination ? `${trip.destination.name}, ${trip.destination.country || ''}` : 'Destination not selected')}</p><div class="trip-card-stats"><span>▦ ${escapeHTML(dateLabel(trip.startDate, { day:'numeric', month:'short' }))} – ${escapeHTML(dateLabel(trip.endDate, { day:'numeric', month:'short' }))}</span><span>☷ ${activityCount} activities</span></div><div class="trip-card-stats"><span>Budget: ${escapeHTML(money(trip.budget, trip.budgetCurrency || 'INR'))}</span></div><div class="trip-card-actions"><button class="button button-primary" data-action="open-trip" data-id="${escapeHTML(trip.id)}">Open trip</button><button class="mini-button" data-action="edit-trip" data-id="${escapeHTML(trip.id)}">Edit</button><button class="mini-button" data-action="duplicate-trip" data-id="${escapeHTML(trip.id)}">Duplicate</button><button class="mini-button" data-action="delete-trip" data-id="${escapeHTML(trip.id)}">Delete</button></div>`;
    grid.append(card);
  });
}
function updateSavedCount() { $('#saved-count').textContent = state.trips.length; }

async function fetchPlaceAndWeather(query, signal) {
  const places = await searchDestinations(query, signal);
  if (!places.length) throw new Error(`No destination found for “${query}”.`);
  const place = places[0];
  const params = new URLSearchParams({ latitude: place.latitude, longitude: place.longitude, current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', forecast_days: '7', timezone: place.timezone || 'auto' });
  const currency = getDestinationCurrency(place);
  const weatherPromise = fetchJSON(`${WEATHER_API}?${params}`, { signal });
  const ratePromise = currency === 'INR' ? Promise.resolve({ rate: 1, date: 'Base currency' }) : fetchJSON(`${CURRENCY_API}/rate/${currency}/INR`, { signal }).catch(() => null);
  const [weather, currencyRate] = await Promise.all([weatherPromise, ratePromise]);
  if (!isRecord(weather) || !isRecord(weather.current) || !isRecord(weather.daily) ||
      !Array.isArray(weather.daily.temperature_2m_max) || !Array.isArray(weather.daily.temperature_2m_min)) {
    throw new Error('The weather service returned incomplete comparison data.');
  }
  return { place, weather, currency, currencyRate };
}
async function compareDestinations(event) {
  event.preventDefault();
  const requestId = ++state.comparisonRequestId;
  state.comparisonController?.abort();
  state.comparisonController = null;
  state.comparison = [];
  $('#comparison-results').replaceChildren();
  const first = $('#compare-city-one').value.trim(); const second = $('#compare-city-two').value.trim();
  if (!first || !second) { setStatus($('#compare-status'), 'Enter both destination names.', true); return; }
  if (first.length < 2 || second.length < 2) { setStatus($('#compare-status'), 'Each destination must have at least two characters.', true); return; }
  if (first.toLowerCase() === second.toLowerCase()) { setStatus($('#compare-status'), 'Choose two different destinations.', true); return; }
  const controller = new AbortController();
  state.comparisonController = controller;
  setStatus($('#compare-status'), 'Loading both destinations in parallel...');
  $('#comparison-results').innerHTML = '<div class="loading-card"><span class="spinner"></span> Loading first destination...</div><div class="loading-card"><span class="spinner"></span> Loading second destination...</div>';
  try {
    const outcomes = await Promise.allSettled([
      fetchPlaceAndWeather(first, controller.signal),
      fetchPlaceAndWeather(second, controller.signal)
    ]);
    if (requestId !== state.comparisonRequestId || controller.signal.aborted) return;
    state.comparison = outcomes.map(result => result.status === 'fulfilled' ? result.value : null);
    $('#comparison-results').innerHTML = outcomes.map((outcome, index) => {
      if (outcome.status === 'rejected') {
        return `<article class="comparison-card"><p class="eyebrow">DESTINATION ${index + 1}</p><h3>${escapeHTML(index === 0 ? first : second)}</h3><div class="inline-error">${escapeHTML(outcome.reason?.message || 'This destination could not be loaded.')} <button class="text-button" data-retry-comparison="${index}">Retry</button></div></article>`;
      }
      const { place, weather, currency, currencyRate } = outcome.value;
      const current = weather.current; const [condition, icon] = getWeatherDescription(current.weather_code);
      const maxTemps = weather.daily.temperature_2m_max;
      const minTemps = weather.daily.temperature_2m_min;
      const average = maxTemps.length ? Math.round(maxTemps.reduce((sum, value, i) => sum + (value + (minTemps[i] ?? value)) / 2, 0) / maxTemps.length) : '—';
      const rateText = currencyRate ? `1 ${currency} = ${Number(currencyRate.rate).toFixed(4)} INR` : 'Rate unavailable';
      return `<article class="comparison-card"><p class="eyebrow">DESTINATION ${index + 1}</p><h3>${escapeHTML(place.name)}, ${escapeHTML(place.country || '')}</h3><div class="compare-temp">${icon} ${Math.round(current.temperature_2m ?? 0)}°C</div><p>${escapeHTML(condition)}</p><div class="comparison-detail"><span>Rain probability</span><strong>${escapeHTML(weather.daily.precipitation_probability_max?.[0] ?? '—')}%</strong></div><div class="comparison-detail"><span>Local time</span><strong>${escapeHTML(formatLocalTime(place.timezone))}</strong></div><div class="comparison-detail"><span>Timezone</span><strong>${escapeHTML(place.timezone || '—')}</strong></div><div class="comparison-detail"><span>Coordinates</span><strong>${Number(place.latitude).toFixed(2)}, ${Number(place.longitude).toFixed(2)}</strong></div><div class="comparison-detail"><span>7-day average</span><strong>${average}°C</strong></div><div class="comparison-detail"><span>Local currency</span><strong>${currency}</strong></div><div class="comparison-detail"><span>Currency to INR</span><strong>${escapeHTML(rateText)}</strong></div><button class="button button-outline button-full" data-action="choose-comparison" data-place-index="${index}">Plan this destination</button></article>`;
    }).join('');
    const failedCount = outcomes.filter(result => result.status === 'rejected').length;
    setStatus($('#compare-status'), failedCount ? `${2 - failedCount} of 2 destinations loaded. Retry the destination that failed.` : 'Comparison ready. Both destination requests ran concurrently.');
  } catch (error) {
    if (requestId === state.comparisonRequestId && !controller.signal.aborted) {
      state.comparison = [];
      $('#comparison-results').replaceChildren();
      setStatus($('#compare-status'), 'The comparison could not be displayed. Try again.', true);
    }
    throw error;
  } finally {
    if (state.comparisonController === controller) state.comparisonController = null;
  }
}

function toggleFavorite() {
  if (!state.selectedDestination) return;
  const place = state.selectedDestination;
  const previousFavorites = state.favorites;
  const exists = state.favorites.some(item => item.id === place.id);
  state.favorites = exists ? state.favorites.filter(item => item.id !== place.id) : [...state.favorites, { id: place.id, name: place.name, country: place.country, latitude: place.latitude, longitude: place.longitude, timezone: place.timezone, country_code: place.country_code }];
  if (!saveStoredData()) {
    state.favorites = previousFavorites;
    return;
  }
  renderFavorites(); updateFavoriteButton(place);
  showToast(exists ? 'Removed from favourites.' : 'Added to favourites.');
}
function renderFavorites() {
  const container = $('#favorite-list'); if (!state.favorites.length) { container.innerHTML = '<p class="muted small">Your favourite places will appear here.</p>'; return; }
  container.innerHTML = state.favorites.map(item => `<button class="favorite-link" data-action="open-favorite" data-id="${escapeHTML(item.id)}">♡ ${escapeHTML(item.name)} <span class="muted">${escapeHTML(item.country || '')}</span></button>`).join('');
}
function updateSettingsView() { $('#settings-theme-toggle').textContent = state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; }
function toggleTheme() {
  const previousTheme = state.theme;
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  if (!saveStoredData()) {
    state.theme = previousTheme;
    return;
  }
  document.body.classList.toggle('dark-theme', state.theme === 'dark');
  $('#theme-toggle').textContent = state.theme === 'dark' ? '☀' : '☾';
  updateSettingsView();
}
function exportTrip() {
  const trip = activeTrip(); if (!trip) { showToast('Create or open a trip before exporting.', 'error'); return; }
  const blob = new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-tripwise.json`;
  document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url); showToast('Trip exported as JSON.');
}

function bindEvents() {
  // Search: input event + debounce; submit allows immediate search.
  $('#city-input').addEventListener('input', event => scheduleSearch(event.target.value));
  $('#search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(state.searchTimer); state.searchTimer = null; runAsync(performSearch($('#city-input').value, 'header')); });
  $('#explore-search-form').addEventListener('submit', event => { event.preventDefault(); runAsync(performSearch($('#explore-city-input').value, 'explore')); });
  $('#city-input').addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    clearTimeout(state.searchTimer);
    state.searchTimer = null;
    cancelSearchRequest();
    state.lastSearchResults = [];
    $('#search-results').replaceChildren();
    $('#search-results').hidden = true;
  });

  // Event delegation: one listener handles buttons created after page load.
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    const nav = target.closest('[data-view]');
    if (nav) { navigate(nav.dataset.view); return; }
    const actionButton = target.closest('[data-action]');
    if (actionButton) {
      const { action, id } = actionButton.dataset;
      if (action === 'edit-activity') openActivityModal(activeTrip()?.activities.find(item => item.id === id));
      if (action === 'delete-activity') deleteActivity(id);
      if (action === 'open-trip') runAsync(openTrip(id));
      if (action === 'edit-trip') openTripModal(state.trips.find(item => item.id === id));
      if (action === 'duplicate-trip') duplicateTrip(id);
      if (action === 'delete-trip') runAsync(deleteTrip(id));
      if (action === 'open-favorite') { const place = state.favorites.find(item => item.id === id); if (place) runAsync(selectDestination(place)); }
      if (action === 'choose-comparison') { const result = state.comparison[Number(actionButton.dataset.placeIndex)]; if (result) runAsync(selectDestination(result.place)); }
      return;
    }
    const resultButton = target.closest('[data-result-index]');
    if (resultButton) {
      const place = state.lastSearchResults[Number(resultButton.dataset.resultIndex)];
      if (place) runAsync(selectDestination(place));
      return;
    }
    const retrySearch = target.closest('[data-retry-search]');
    if (retrySearch) { runAsync(performSearch(retrySearch.dataset.retrySearch, state.currentView === 'search' ? 'explore' : 'header')); return; }
    const retryComparison = target.closest('[data-retry-comparison]');
    if (retryComparison) { const field = Number(retryComparison.dataset.retryComparison) === 0 ? '#compare-city-one' : '#compare-city-two'; const query = $(field).value; const other = Number(retryComparison.dataset.retryComparison) === 0 ? $('#compare-city-two').value : $('#compare-city-one').value; $('#compare-city-one').value = Number(retryComparison.dataset.retryComparison) === 0 ? query : other; $('#compare-city-two').value = Number(retryComparison.dataset.retryComparison) === 0 ? other : query; runAsync(compareDestinations(new Event('submit', { cancelable: true }))); return; }
  });

  $('#refresh-button').addEventListener('click', () => state.selectedDestination ? runAsync(loadWeather(state.selectedDestination)) : showToast('Search for a destination first.', 'error'));
  $('#theme-toggle').addEventListener('click', toggleTheme);
  $('#settings-theme-toggle').addEventListener('click', toggleTheme);
  $('#top-saved-button').addEventListener('click', () => navigate('saved'));
  $('#favorite-button').addEventListener('click', toggleFavorite);
  $('#currency-form').addEventListener('submit', event => runAsync(convertCurrency(event)));
  $('#swap-currencies').addEventListener('click', () => { const from = $('#currency-from'); const to = $('#currency-to'); const value = from.value; from.value = to.value; to.value = value; });
  $('#currency-result').addEventListener('click', event => { if (event.target instanceof Element && event.target.closest('#retry-conversion')) runAsync(convertCurrency()); });
  $('#weather-error').addEventListener('click', event => { if (event.target instanceof Element && event.target.closest('#retry-weather-button') && state.selectedDestination) runAsync(loadWeather(state.selectedDestination)); });

  $('#add-activity-button').addEventListener('click', () => openActivityModal());
  $('#itinerary-add-button').addEventListener('click', () => openActivityModal());
  $('#itinerary-date-filter').addEventListener('change', renderItinerary);
  $('#itinerary-category-filter').addEventListener('change', renderItinerary);
  $('#full-date-filter').addEventListener('change', renderItinerary);
  $('#full-category-filter').addEventListener('change', renderItinerary);
  $('#clear-filters').addEventListener('click', () => { $('#itinerary-date-filter').value = ''; $('#itinerary-category-filter').value = 'all'; renderItinerary(); });
  $('#edit-budget-button').addEventListener('click', openBudgetModal);
  $('#save-trip-button').addEventListener('click', () => openTripModal(activeTrip()));
  $('#new-trip-button').addEventListener('click', () => openTripModal());
  $('#compare-form').addEventListener('submit', event => runAsync(compareDestinations(event)));
  $('#export-trip-button').addEventListener('click', exportTrip);
  $('#print-trip-button').addEventListener('click', () => window.print());
  $('#clear-favorites-button').addEventListener('click', () => {
    if (!window.confirm('Clear all favourite destinations?')) return;
    const previousFavorites = state.favorites;
    state.favorites = [];
    if (!saveStoredData()) { state.favorites = previousFavorites; return; }
    renderFavorites(); updateFavoriteButton(); showToast('Favourites cleared.');
  });
  $('#clear-data-button').addEventListener('click', () => {
    if (!window.confirm('Delete all saved trips, activities, favourites and preferences from this browser?')) return;
    try { localStorage.removeItem(STORAGE_KEY); }
    catch (error) {
      console.error('Could not clear TripWise data:', error);
      showToast('TripWise data could not be cleared. Check your browser storage settings and try again.', 'error');
      return;
    }
    clearTimeout(state.searchTimer);
    state.searchTimer = null;
    cancelSearchRequest();
    state.lastSearchResults = [];
    $('#search-results').replaceChildren();
    $('#search-results').hidden = true;
    $('#explore-results').innerHTML = '<div class="empty-state"><span>⌕</span><strong>Somewhere new is waiting</strong><p>Search for a city to see matching destinations.</p></div>';
    state.comparisonRequestId++;
    state.comparisonController?.abort();
    state.comparisonController = null;
    state.comparison = [];
    $('#comparison-results').replaceChildren();
    setStatus($('#compare-status'), '');
    state.trips = []; state.favorites = []; state.activeTripId = null; state.theme = 'light';
    clearDestinationView();
    document.body.classList.remove('dark-theme');
    $('#theme-toggle').textContent = '☾';
    updateSettingsView();
    renderSavedTrips(); renderFavorites(); updateSavedCount(); renderBudget(); renderItinerary();
    showToast('Local TripWise data cleared.');
  });

  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', event => { if (event.target === $('#modal-backdrop')) closeModal(); });
  $('#modal-content').addEventListener('click', event => { if (event.target instanceof Element && event.target.closest('#cancel-modal')) closeModal(); });
  $('#modal-content').addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === 'activity-form') saveActivity(event, form);
    if (form.id === 'budget-form') saveBudget(event, form);
    if (form.id === 'trip-form') saveTrip(event, form);
  });
  document.addEventListener('keydown', handleModalKeydown);
}

function startClock() {
  const update = () => {
    if (!state.selectedDestination) return;
    const time = formatLocalTime(state.selectedDestination.timezone);
    $('#destination-clock').textContent = time;
    $('#header-local-time').textContent = `${state.selectedDestination.name} · ${time}`;
  };
  update(); setInterval(update, 30000);
}
function initialiseApp() {
  loadStoredData();
  document.body.classList.toggle('dark-theme', state.theme === 'dark');
  $('#theme-toggle').textContent = state.theme === 'dark' ? '☀' : '☾';
  bindEvents(); renderSavedTrips(); renderFavorites(); updateSavedCount(); renderBudget(); renderItinerary(); updateSettingsView();
  if (state.selectedDestination) {
    $('#destination-dashboard').hidden = false; $('#welcome-panel').hidden = true;
    $('#destination-title').textContent = state.selectedDestination.name;
    $('#destination-meta').textContent = [state.selectedDestination.admin1, state.selectedDestination.country].filter(Boolean).join(', ');
    $('#destination-timezone').textContent = state.selectedDestination.timezone || 'Timezone unavailable';
    updateFavoriteButton();
    $('#destination-facts').innerHTML = `<span class="fact-chip">⌖ ${Number(state.selectedDestination.latitude).toFixed(2)}, ${Number(state.selectedDestination.longitude).toFixed(2)}</span><span class="fact-chip">◷ ${escapeHTML(state.selectedDestination.timezone || 'Timezone unavailable')}</span><span class="fact-chip">¤ Local currency: ${getDestinationCurrency(state.selectedDestination)}</span>`;
    loadWeather(state.selectedDestination);
  }
  startClock();
}

document.addEventListener('DOMContentLoaded', initialiseApp);
