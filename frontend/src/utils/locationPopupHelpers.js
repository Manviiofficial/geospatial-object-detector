import maplibregl from 'maplibre-gl';

const POPULATION_UNAVAILABLE = 'Population data unavailable';
const ASSUMED_SUFFIX = ' (assumed)';

const getAssumedPopulation = () => {
  const parsedPopulation = Number(process.env.REACT_APP_ASSUMED_POPULATION);
  return Number.isFinite(parsedPopulation) && parsedPopulation > 0 ? parsedPopulation : null;
};

export const getPopulationDisplay = (populationDetails = null) => {
  const realPopulation = Number(populationDetails?.population);

  if (Number.isFinite(realPopulation) && realPopulation > 0) {
    return { value: realPopulation, isAssumed: false };
  }

  const assumedPopulation = getAssumedPopulation();
  if (Number.isFinite(assumedPopulation) && assumedPopulation > 0) {
    return { value: assumedPopulation, isAssumed: true };
  }

  return null;
};

const formatPopulation = (population, isAssumed = false) => {
  if (population === undefined || population === null || population === '') {
    return POPULATION_UNAVAILABLE;
  }

  const parsedPopulation = Number(population);
  if (!Number.isFinite(parsedPopulation) || parsedPopulation <= 0) {
    return POPULATION_UNAVAILABLE;
  }

  const formattedPopulation = new Intl.NumberFormat('en-US').format(parsedPopulation);
  return isAssumed ? `${formattedPopulation}${ASSUMED_SUFFIX}` : formattedPopulation;
};

const createPopupMarkup = ({ city, state, country, population, formatted, populationIsAssumed = false }) => {
  const locationLabel = [city || formatted || 'Unknown location', state, country]
    .filter(Boolean)
    .join(', ');

  return `
    <div style="min-width: 210px; font-family: Inter, Arial, sans-serif; color: #111827;">
      <div style="font-size: 0.85rem; font-weight: 700; color: #1d4ed8; margin-bottom: 6px;">
        ${locationLabel || 'Location'}
      </div>
      <div style="font-size: 0.95rem; margin-bottom: 8px;">
        ${city || 'Location'}
      </div>
      <div style="font-size: 0.9rem; color: #4b5563; margin-bottom: 4px;">
        ${[state, country].filter(Boolean).join(', ') || 'Location details unavailable'}
      </div>
      <div style="font-size: 0.9rem; color: #111827; font-weight: 600;">
        Population: ${formatPopulation(population, populationIsAssumed)}
      </div>
    </div>
  `;
};

export const reverseGeocode = async (lat, lng, apiKey) => {
  // Call the Geoapify reverse geocoding API to resolve the clicked point into a readable place name.
  if (!apiKey) {
    return null;
  }

  const response = await fetch(
    `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&apiKey=${apiKey}`,
    {
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    return null;
  }

  const data = await response.json();
  const feature = data.features?.[0];
  const properties = feature?.properties || {};

  return {
    formatted: properties.formatted || null,
    city: properties.city || properties.name || null,
    state: properties.state || properties.region || null,
    country: properties.country || null,
  };
};

export const fetchPopulationData = async (lat, lng, username) => {
  // Call the GeoNames free API to fetch the nearest populated place and its population.
  if (!username) {
    return null;
  }

  const response = await fetch(
    `https://api.geonames.org/findNearbyPlaceNameJSON?lat=${lat}&lng=${lng}&username=${username}`,
    {
      headers: {
        Accept: 'application/json',
      },
    }
  );

  if (!response.ok) {
    return null;
  }

  const data = await response.json();
  const nearestPlace = data.geonames?.[0];

  if (!nearestPlace) {
    return null;
  }

  const rawPopulation = Number(nearestPlace.population);

  return {
    name: nearestPlace.name || null,
    state: nearestPlace.adminName1 || null,
    country: nearestPlace.countryName || null,
    population: Number.isFinite(rawPopulation) && rawPopulation > 0 ? rawPopulation : null,
  };
};

export const showPopulationPopup = (map, location, { locationDetails = null, populationDetails = null } = {}) => {
  // Build a MapLibre popup that keeps the existing map styling and overlays the clicked location.
  if (!map || !location) {
    return null;
  }

  const populationDisplay = getPopulationDisplay(populationDetails);

  const popup = new maplibregl.Popup({
    offset: 25,
    closeButton: true,
    closeOnClick: true,
  })
    .setLngLat([location.lng, location.lat])
    .setHTML(
      createPopupMarkup({
        city: populationDetails?.name || locationDetails?.city || 'Unknown location',
        state: populationDetails?.state || locationDetails?.state || null,
        country: populationDetails?.country || locationDetails?.country || null,
        population: populationDisplay?.value ?? null,
        formatted: locationDetails?.formatted || null,
        populationIsAssumed: populationDisplay?.isAssumed ?? false,
      })
    )
    .addTo(map);

  return popup;
};

export { POPULATION_UNAVAILABLE };
