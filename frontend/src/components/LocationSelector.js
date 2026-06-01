import React, { useEffect, useRef, useState } from 'react';
import '@geoapify/geocoder-autocomplete/styles/minimal.css';
import { GeocoderAutocomplete } from '@geoapify/geocoder-autocomplete';
import GeoapifyMap from './GeoapifyMap';

const INDIA_BOUNDS = [
  [8.0, 68.0],
  [37.0, 98.0],
];

function LocationSelector({ initialLocation, onSelect, onClose }) {
  const [pinLocation, setPinLocation] = useState(initialLocation || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const autocompleteContainerRef = useRef(null);

  useEffect(() => {
    setPinLocation(initialLocation || null);
  }, [initialLocation]);

  useEffect(() => {
    const apiKey = process.env.REACT_APP_GEOAPIFY_KEY;
    if (!apiKey) return undefined;

    // prefer a stable element id for the container, fallback to the ref
    const container = document.getElementById('geoapify-autocomplete') || autocompleteContainerRef.current;
    if (!container || typeof container.appendChild !== 'function') {
      // container is not a valid DOM element
      // log to help debug runtime issues where ref isn't a real HTMLElement
      // eslint-disable-next-line no-console
      console.warn('GeocoderAutocomplete container is invalid:', container);
      return undefined;
    }

    // Remove any previously-initialized autocomplete elements to avoid duplicates
    const existingContainers = container.querySelectorAll('.geoapify-geocoder-autocomplete-container, .geoapify-places-list');
    existingContainers.forEach((el) => el.remove());

    const geocoder = new GeocoderAutocomplete(container, apiKey, {
      placeholder: 'Search for a place, address, or landmark',
      limit: 5,
    });

    geocoder.on('select', (value) => {
      const lat = value?.properties?.lat;
      const lon = value?.properties?.lon;
      const formatted = value?.properties?.formatted || value?.properties?.name || '';
      if (lat && lon) {
        setPinLocation({ lat: Number(lat), lng: Number(lon) });
        setSearchQuery(formatted);
        setSearchResults([]);
        setSearchError(null);
      }
    });

    return () => {
      try {
        if (geocoder && geocoder.componentWrapper && geocoder.componentWrapper.parentNode) {
          geocoder.componentWrapper.parentNode.removeChild(geocoder.componentWrapper);
        }
      } catch (err) {
        // ignore cleanup errors
      }
    };
  }, []);

  const mapCenter = pinLocation || { lat: 22.0, lng: 82.0 };
  const mapZoom = pinLocation ? 15 : 5;

  const searchLocation = async (query) => {
    const searchText = (query ?? searchQuery).trim();
    if (!searchText) return;

    setSearchError(null);
    setSearchLoading(true);
    setSearchResults([]);

    try {
      const apiKey = process.env.REACT_APP_GEOAPIFY_KEY;
      if (!apiKey) {
        throw new Error('Missing Geoapify API key.');
      }
      const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(searchText)}&limit=10&apiKey=${apiKey}`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        throw new Error('Search request failed');
      }
      const data = await res.json();
      const results = data.features || [];
      if (!results.length) {
        setSearchError('No matching locations found. Try a different query.');
        return;
      }
      setSearchResults(results);
    } catch (error) {
      console.error('Location search error', error);
      setSearchError('Unable to search location. Please try again later.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearchSelect = (feature) => {
    const latitude = feature?.properties?.lat;
    const longitude = feature?.properties?.lon;
    const label = feature?.properties?.formatted || feature?.properties?.name || '';
    if (latitude && longitude) {
      setPinLocation({ lat: Number(latitude), lng: Number(longitude) });
      setSearchQuery(label);
      setSearchResults([]);
      setSearchError(null);
    }
  };

  const onSearchKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      searchLocation(searchQuery);
    }
  };

  return (
    <div className="panel card location-selector-card">
      <div className="panel-header">Pick Approximate Location</div>
      <p>Search or click on the map to drop a pin near the map screenshot area.</p>

      {/* Geoapify will render its own input inside the container below. */}

      <div id="geoapify-autocomplete" ref={autocompleteContainerRef} />

      {searchError && <div className="location-search-error">{searchError}</div>}

      {searchResults.length > 0 && (
        <div className="location-search-results">
          {searchResults.map((result) => (
            <button
              key={`${result.properties.place_id || result.properties.osm_id}-${result.properties.lat}-${result.properties.lon}`}
              type="button"
              className="location-search-result"
              onClick={() => handleSearchSelect(result)}
            >
              <span>{result.properties.formatted || result.properties.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="location-map-wrapper" style={{ height: '320px', width: '100%' }}>
        <GeoapifyMap
          center={mapCenter}
          zoom={mapZoom}
          onMapClick={(coords) => setPinLocation(coords)}
          selectedLocation={pinLocation}
          measurePoints={[]}
          validSelectedObjectPoints={[]}
        />
      </div>

      <div className="location-selector-actions">
        <button
          className="location-action-button"
          onClick={() => pinLocation && onSelect(pinLocation)}
          disabled={!pinLocation}
        >
          Confirm Location
        </button>
        <button className="location-action-button secondary" onClick={onClose}>
          Close
        </button>
      </div>

      {pinLocation && (
        <div className="location-info">
          Selected: {pinLocation.lat.toFixed(5)}, {pinLocation.lng.toFixed(5)}
        </div>
      )}
    </div>
  );
}

export default LocationSelector;
