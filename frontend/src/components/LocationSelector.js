import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

function LocationPicker({ position, onPositionChange }) {
  useMapEvents({
    click(e) {
      onPositionChange(e.latlng);
    },
  });

  return position ? <Marker position={position} /> : null;
}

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

  useEffect(() => {
    setPinLocation(initialLocation || null);
  }, [initialLocation]);

  const mapCenter = pinLocation || { lat: 22.0, lng: 82.0 };
  const mapZoom = pinLocation ? 15 : 5;

  const searchLocation = async () => {
    const query = searchQuery.trim();
    if (!query) return;

    setSearchError(null);
    setSearchLoading(true);
    setSearchResults([]);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=in`;
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
        },
      });
      if (!res.ok) {
        throw new Error('Search request failed');
      }
      const results = await res.json();
      if (!Array.isArray(results) || results.length === 0) {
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

  const handleSearchSelect = (result) => {
    setPinLocation({ lat: parseFloat(result.lat), lng: parseFloat(result.lon) });
    setSearchResults([]);
    setSearchQuery(result.display_name || '');
  };

  const onSearchKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      searchLocation();
    }
  };

  return (
    <div className="panel card location-selector-card">
      <div className="panel-header">Pick Approximate Location</div>
      <p>Search or click on the map to drop a pin near the map screenshot area.</p>
      <div className="location-search-box">
        <input
          type="search"
          placeholder="Search for a place, address, or landmark"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
        />
        <button type="button" onClick={searchLocation} disabled={searchLoading || !searchQuery.trim()}>
          {searchLoading ? 'Searching...' : 'Search'}
        </button>
      </div>
      {searchError && <div className="location-search-error">{searchError}</div>}
      {searchResults.length > 0 && (
        <div className="location-search-results">
          {searchResults.map((result) => (
            <button
              key={`${result.place_id}-${result.osm_id}`}
              type="button"
              className="location-search-result"
              onClick={() => handleSearchSelect(result)}
            >
              <span>{result.display_name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="location-map-wrapper">
        <MapContainer
          center={[mapCenter.lat, mapCenter.lng]}
          zoom={mapZoom}
          scrollWheelZoom
          maxBounds={INDIA_BOUNDS}
          bounds={INDIA_BOUNDS}
          style={{ height: '320px', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LocationPicker position={pinLocation} onPositionChange={setPinLocation} />
        </MapContainer>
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
