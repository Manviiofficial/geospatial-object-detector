import React, { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fetchPopulationData, reverseGeocode, showPopulationPopup } from '../utils/locationPopupHelpers';

const GEOAPIFY_STYLE_URL = (apiKey) =>
  `https://maps.geoapify.com/v1/styles/osm-carto/style.json?apiKey=${apiKey}`;

const defaultMarkerStyle = (labelText, backgroundColor = '#2563eb') => {
  const element = document.createElement('div');
  element.style.display = 'flex';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';
  element.style.width = '30px';
  element.style.height = '30px';
  element.style.borderRadius = '50%';
  element.style.background = backgroundColor;
  element.style.color = '#fff';
  element.style.fontSize = '12px';
  element.style.fontWeight = '700';
  element.style.border = '2px solid rgba(255,255,255,0.9)';
  element.style.boxShadow = '0 0 10px rgba(0, 0, 0, 0.15)';
  element.style.cursor = 'pointer';
  element.textContent = labelText;
  return element;
};

const createHandleMarker = () => {
  const element = document.createElement('div');
  element.style.display = 'flex';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';
  element.style.width = '48px';
  element.style.height = '24px';
  element.style.padding = '4px 6px';
  element.style.borderRadius = '14px';
  element.style.background = '#2563eb';
  element.style.color = '#fff';
  element.style.fontSize = '11px';
  element.style.fontWeight = '700';
  element.style.border = '2px solid rgba(255,255,255,0.95)';
  element.style.boxShadow = '0 1px 8px rgba(0,0,0,0.25)';
  element.style.cursor = 'grab';
  element.textContent = 'Drag';
  return element;
};

const createGeoJsonCircle = (center, radiusMeters, points = 64) => {
  const coords = [];
  const lat = center.lat;
  const lng = center.lng;
  const latRadius = radiusMeters / 111320;
  const lngRadius = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));

  for (let i = 0; i < points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    coords.push([lng + Math.cos(angle) * lngRadius, lat + Math.sin(angle) * latRadius]);
  }
  coords.push(coords[0]);
  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
    properties: {},
  };
};

export default function GeoapifyMap({
  center,
  zoom,
  onMapClick,
  selectedLocation,
  selectedObject,
  validSelectedObjectPoints,
  selectedObjectCenter,
  shapeMovable,
  onShapeDragStart,
  onShapeDragEnd,
  measurePoints,
  popupEnabled = true,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const populationPopupRef = useRef(null);
  const [loadError, setLoadError] = useState(null);
  const [isReady, setIsReady] = useState(false);
  const apiKey = process.env.REACT_APP_GEOAPIFY_KEY;
  const geoNamesUsername = process.env.REACT_APP_GEONAMES_USERNAME;

  const closePopulationPopup = useCallback(() => {
    populationPopupRef.current?.remove();
    populationPopupRef.current = null;
  }, []);

  const handlePopulationPopup = useCallback(async (coordinates) => {
    // Keep the popup flow separate from the existing map click behavior so the current tools stay intact.
    closePopulationPopup();

    if (!mapRef.current) {
      return;
    }

    let locationDetails = null;
    let populationDetails = null;

    try {
      // Resolve the clicked point with Geoapify reverse geocoding.
      locationDetails = await reverseGeocode(coordinates.lat, coordinates.lng, apiKey);
    } catch (error) {
      console.error('Reverse geocode failed for clicked location', error);
    }

    try {
      // Fetch the nearest populated place and population from GeoNames.
      populationDetails = await fetchPopulationData(coordinates.lat, coordinates.lng, geoNamesUsername);
    } catch (error) {
      console.error('GeoNames population lookup failed for clicked location', error);
    }

    populationPopupRef.current = showPopulationPopup(mapRef.current, coordinates, {
      locationDetails,
      populationDetails,
    });
  }, [apiKey, closePopulationPopup, geoNamesUsername]);

  useEffect(() => {
    if (!apiKey) {
      setLoadError('Missing Geoapify API key. Set REACT_APP_GEOAPIFY_KEY in .env.local.');
      return;
    }

    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: GEOAPIFY_STYLE_URL(apiKey),
      center: [center.lng, center.lat],
      zoom,
      attributionControl: true,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'top-right');

    map.on('load', () => {
      setIsReady(true);
      if (!map.getSource('selected-shape')) {
        map.addSource('selected-shape', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'selected-shape-fill',
          type: 'fill',
          source: 'selected-shape',
          paint: {
            'fill-color': '#2563eb',
            'fill-opacity': 0.15,
          },
        });

        map.addLayer({
          id: 'selected-shape-line',
          type: 'line',
          source: 'selected-shape',
          paint: {
            'line-color': '#2563eb',
            'line-width': 3,
            'line-opacity': 0.85,
          },
        });
      }

      if (!map.getSource('measure-line')) {
        map.addSource('measure-line', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        map.addLayer({
          id: 'measure-line-layer',
          type: 'line',
          source: 'measure-line',
          paint: {
            'line-color': '#ef4444',
            'line-width': 3,
            'line-dasharray': [6, 8],
          },
        });
      }
    });

    map.on('click', (event) => {
      const coordinates = event.lngLat;
      // Preserve the existing click flow for selection and feature detection.
      onMapClick?.({ lat: coordinates.lat, lng: coordinates.lng });

      // Show the population popup on every map click without changing the current markers or layers.
      void handlePopulationPopup({ lat: coordinates.lat, lng: coordinates.lng });
    });

    map.on('error', (evt) => {
      const message = evt.error?.message || evt.error?.statusText || 'Map failed to load.';
      if (/invalid|unauthorized|authentication/i.test(message)) {
        setLoadError('Invalid Geoapify API key. Please verify REACT_APP_GEOAPIFY_KEY.');
      } else if (/rate limit|quota/i.test(message)) {
        setLoadError('Geoapify rate limit reached. Please wait or upgrade your API plan.');
      } else {
        setLoadError(message);
      }
    });

    mapRef.current = map;

    return () => {
      closePopulationPopup();
      markersRef.current.forEach((marker) => marker.remove());
      map.remove();
      mapRef.current = null;
    };
  }, [apiKey, center.lng, center.lat, zoom, onMapClick, handlePopulationPopup, closePopulationPopup]);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.easeTo({
      center: [center.lng, center.lat],
      zoom,
      duration: 600,
    });
  }, [center, zoom]);

  const clearMarkers = useCallback(() => {
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];
  }, []);

  const createPopup = useCallback((text) => new maplibregl.Popup({ offset: 25 }).setText(text), []);

  const addPinMarker = useCallback((point, label, popupText, options = {}) => {
    const element = defaultMarkerStyle(label || '', options.color || '#2563eb');
    if (options.custom) {
      Object.keys(options.custom).forEach((key) => {
        element.style[key] = options.custom[key];
      });
    }

    const marker = new maplibregl.Marker({ element, draggable: !!options.draggable, anchor: 'bottom' })
      .setLngLat([point.lng, point.lat])
      .addTo(mapRef.current);

    if (popupText && popupEnabled) {
      marker.setPopup(createPopup(popupText));
    }

    if (options.onDragStart) {
      marker.on('dragstart', options.onDragStart);
    }
    if (options.onDragEnd) {
      marker.on('dragend', (evt) => {
        options.onDragEnd({ target: { getLatLng: () => ({ lat: evt.target.getLngLat().lat, lng: evt.target.getLngLat().lng }) } });
      });
    }

    markersRef.current.push(marker);
    return marker;
  }, [createPopup, popupEnabled]);

  const addHandleMarker = useCallback((point) => {
    const element = createHandleMarker();
    const marker = new maplibregl.Marker({ element, draggable: true, anchor: 'center' })
      .setLngLat([point.lng, point.lat])
      .addTo(mapRef.current);

    marker.on('dragstart', () => { onShapeDragStart?.(); });
    marker.on('dragend', (evt) => {
      onShapeDragEnd?.({ target: { getLatLng: () => ({ lat: evt.target.getLngLat().lat, lng: evt.target.getLngLat().lng }) } });
    });

    markersRef.current.push(marker);
  }, [onShapeDragEnd, onShapeDragStart]);

  useEffect(() => {
    if (!mapRef.current || !isReady) return;

    clearMarkers();

    if (selectedLocation) {
      addPinMarker(selectedLocation, '', 'Selected location', { color: '#16a34a' });
    }

    validSelectedObjectPoints.forEach((point) => {
      addPinMarker(point, point.label, `${point.label}: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`, {
        color: '#111827',
        custom: { width: '32px', height: '32px', fontSize: '11px' },
      });
    });

    if (shapeMovable && selectedObjectCenter) {
      addHandleMarker(selectedObjectCenter);
    }

    measurePoints.forEach((point, index) => {
      addPinMarker(point, `${index + 1}`, `Distance point ${index + 1}`, {
        color: '#ef4444',
      });
    });

    const shapeFeature = selectedObject
      ? selectedObject.type === 'circle' && selectedObject.center
        ? createGeoJsonCircle(selectedObject.center, selectedObject.radius || 10)
        : {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [validSelectedObjectPoints.map((pt) => [pt.lng, pt.lat]).concat([[validSelectedObjectPoints[0]?.lng, validSelectedObjectPoints[0]?.lat]])],
            },
            properties: {},
          }
      : null;

    const selectedShapeSource = mapRef.current.getSource('selected-shape');
    if (selectedShapeSource) {
      selectedShapeSource.setData({
        type: 'FeatureCollection',
        features: shapeFeature ? [shapeFeature] : [],
      });
    }

    const measureLineSource = mapRef.current.getSource('measure-line');
    const measureFeature = measurePoints.length === 2
      ? {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: measurePoints.map((pt) => [pt.lng, pt.lat]),
          },
          properties: {},
        }
      : null;

    if (measureLineSource) {
      measureLineSource.setData({
        type: 'FeatureCollection',
        features: measureFeature ? [measureFeature] : [],
      });
    }
  }, [
    addHandleMarker,
    addPinMarker,
    clearMarkers,
    isReady,
    measurePoints,
    popupEnabled,
    selectedLocation,
    selectedObject,
    selectedObjectCenter,
    shapeMovable,
    validSelectedObjectPoints,
  ]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {loadError && (
        <div style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          padding: '12px 16px',
          background: 'rgba(255,255,255,0.96)',
          border: '1px solid #e5e7eb',
          borderRadius: 10,
          boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
          zIndex: 10,
          color: '#111827',
          fontSize: '0.95rem',
        }}>
          <strong>Map load error:</strong> {loadError}
        </div>
      )}
    </div>
  );
}
