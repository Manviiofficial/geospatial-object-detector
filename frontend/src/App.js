import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import './App.css';
import NotesPanel from './components/NotesPanel';
import ObjectsList from './components/ObjectsList';
import LocationSelector from './components/LocationSelector';
import axios from 'axios';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polygon,
  Circle,
  Polyline,
  useMap,
  useMapEvents,
} from 'react-leaflet';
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

const DEFAULT_CENTER = { lat: 22.0, lng: 82.0 };
const DEFAULT_ZOOM = 5;

const MapClickHandler = ({ onMapClick }) => {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng);
    },
  });
  return null;
};

const MapViewUpdater = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);
  return null;
};

const toPointsWithLabels = (geometry) =>
  geometry.map((pt, idx) => ({ lat: pt.lat, lng: pt.lon, label: `P${idx + 1}` }));

const getPolygonCentroid = (points) => {
  if (!points || points.length === 0) return null;
  const sum = points.reduce(
    (acc, pt) => ({ lat: acc.lat + pt.lat, lng: acc.lng + pt.lng }),
    { lat: 0, lng: 0 }
  );
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
};

const toRadians = (degrees) => (degrees * Math.PI) / 180;

const getDistanceMeters = (a, b) => {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const haversine = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return 6371000 * c;
};

const pointInPolygon = (point, polygon) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect = ((yi > point.lat) !== (yj > point.lat)) &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

const subtractPoints = (a, b) => ({ x: a.lng - b.lng, y: a.lat - b.lat });
const dotProduct = (a, b) => a.x * b.x + a.y * b.y;
const magnitude = (v) => Math.sqrt(v.x * v.x + v.y * v.y);

const isRectangleShape = (points) => {
  if (points.length !== 4) return false;
  const v0 = subtractPoints(points[1], points[0]);
  const v1 = subtractPoints(points[2], points[1]);
  const v2 = subtractPoints(points[3], points[2]);
  const v3 = subtractPoints(points[0], points[3]);
  const sides = [v0, v1, v2, v3];
  const lengths = sides.map((v) => magnitude(v));
  const averageLength = lengths.reduce((sum, val) => sum + val, 0) / 4;
  if (averageLength === 0) return false;
  const parallelTolerance = 0.18;
  const rightAngleTolerance = 0.2;

  const checkParallel = (a, b) => {
    const denom = magnitude(a) * magnitude(b);
    if (denom === 0) return false;
    const cos = Math.abs(dotProduct(a, b) / denom);
    return Math.abs(cos - 1) < parallelTolerance;
  };

  const checkRightAngle = (a, b) => {
    const denom = magnitude(a) * magnitude(b);
    if (denom === 0) return false;
    const cos = dotProduct(a, b) / denom;
    return Math.abs(cos) < rightAngleTolerance;
  };

  return (
    checkParallel(v0, v2) &&
    checkParallel(v1, v3) &&
    checkRightAngle(v0, v1) &&
    checkRightAngle(v1, v2) &&
    lengths.every((len) => Math.abs(len - averageLength) / averageLength < 0.55)
  );
};

const isCircleLike = (points) => {
  if (points.length <= 6) return false;
  const center = getPolygonCentroid(points);
  if (!center) return false;
  const distances = points.map((pt) => getDistanceMeters(center, pt));
  const mean = distances.reduce((sum, d) => sum + d, 0) / distances.length;
  const variance = distances.reduce((sum, d) => sum + Math.pow(d - mean, 2), 0) / distances.length;
  const spread = Math.sqrt(variance);
  return mean > 5 && spread / mean < 0.18;
};

const getFeatureTypeFromTags = (tags = {}) => {
  if (!tags) return 'feature';
  if (tags.amenity) return tags.amenity;
  if (tags.leisure) return tags.leisure;
  if (tags.landuse) return tags.landuse;
  if (tags.natural) return tags.natural;
  if (tags.building) return tags.building === 'yes' ? 'building' : tags.building;
  if (tags.shop) return tags.shop;
  if (tags.tourism) return tags.tourism;
  if (tags.highway) return 'road';
  return 'feature';
};

const getFeaturePriority = (tags = {}) => {
  if (!tags) return 0;
  if (tags.amenity) return 100;
  if (tags.leisure) return 90;
  if (tags.landuse) return 80;
  if (tags.natural) return 70;
  if (tags.building) return 60;
  if (tags.office) return 55;
  if (tags.shop) return 55;
  if (tags.tourism) return 50;
  if (tags.boundary) return 40;
  return 10;
};

const getFeatureDisplayName = (tags = {}, fallback) =>
  tags.name || tags['name:en'] || tags.ref || fallback || 'Unnamed feature';

const polygonArea = (polygon) => {
  if (!polygon || polygon.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length;
    area += polygon[i].lng * polygon[j].lat - polygon[j].lng * polygon[i].lat;
  }
  return Math.abs(area / 2);
};

const metersToLatDegrees = (meters) => meters / 111320;
const metersToLngDegrees = (lat, meters) => meters / (111320 * Math.cos(toRadians(lat)));

const createFallbackShapePoints = (lat, lng, radiusMeters = 18, pointCount = 8) => {
  const latRadius = metersToLatDegrees(radiusMeters);
  const lngRadius = metersToLngDegrees(lat, radiusMeters);
  return Array.from({ length: pointCount }, (_, index) => {
    const angle = (index / pointCount) * Math.PI * 2;
    return {
      lat: lat + Math.sin(angle) * latRadius,
      lng: lng + Math.cos(angle) * lngRadius,
      label: `P${index + 1}`,
    };
  });
};

const getElementPoints = (element) => {
  if (Array.isArray(element.geometry) && element.geometry.length >= 3) {
    return toPointsWithLabels(element.geometry);
  }

  if (element.type === 'node' && typeof element.lat === 'number' && typeof element.lon === 'number') {
    return createFallbackShapePoints(element.lat, element.lon);
  }

  return [];
};

const selectFeatureElement = (elements, clickPoint) => {
  if (!elements || elements.length === 0) return null;

  const candidates = elements
    .map((element) => {
      let polygon = [];
      let inside = false;
      let distance = Infinity;
      if (Array.isArray(element.geometry) && element.geometry.length >= 3) {
        polygon = element.geometry.map((pt) => ({ lat: pt.lat, lng: pt.lon }));
        inside = pointInPolygon(clickPoint, polygon);
        distance = pointPolygonDistance(clickPoint, polygon);
      } else if (element.type === 'node' && typeof element.lat === 'number' && typeof element.lon === 'number') {
        const point = { lat: element.lat, lng: element.lon };
        distance = getDistanceMeters(clickPoint, point);
      }

      return {
        element,
        polygon,
        inside,
        distance,
        priority: getFeaturePriority(element.tags),
        area: polygonArea(polygon),
      };
    })
    .filter((candidate) => candidate.distance < Infinity);

  if (candidates.length === 0) return null;

  const insideCandidates = candidates.filter((candidate) => candidate.inside);
  if (insideCandidates.length > 0) {
    insideCandidates.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return a.area - b.area;
    });
    return insideCandidates[0].element;
  }

  const nearbyCandidates = candidates.filter((candidate) => candidate.distance <= 80);
  if (nearbyCandidates.length > 0) {
    nearbyCandidates.sort((a, b) => {
      if (a.distance !== b.distance) return a.distance - b.distance;
      return b.priority - a.priority;
    });
    return nearbyCandidates[0].element;
  }

  candidates.sort((a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    return b.priority - a.priority;
  });
  return candidates[0].element;
};

const buildOverpassQuery = (lat, lng) =>
  `[out:json][timeout:25];(
    node["building"](around:300,${lat},${lng});
    way["building"](around:300,${lat},${lng});
    relation["building"](around:300,${lat},${lng});
    node["amenity"](around:300,${lat},${lng});
    way["amenity"](around:300,${lat},${lng});
    relation["amenity"](around:300,${lat},${lng});
    node["leisure"](around:300,${lat},${lng});
    way["leisure"](around:300,${lat},${lng});
    relation["leisure"](around:300,${lat},${lng});
    node["landuse"](around:300,${lat},${lng});
    way["landuse"](around:300,${lat},${lng});
    relation["landuse"](around:300,${lat},${lng});
    node["natural"](around:300,${lat},${lng});
    way["natural"](around:300,${lat},${lng});
    relation["natural"](around:300,${lat},${lng});
    node["tourism"](around:300,${lat},${lng});
    way["tourism"](around:300,${lat},${lng});
    relation["tourism"](around:300,${lat},${lng});
    node["shop"](around:300,${lat},${lng});
    way["shop"](around:300,${lat},${lng});
    relation["shop"](around:300,${lat},${lng});
    node["office"](around:300,${lat},${lng});
    way["office"](around:300,${lat},${lng});
    relation["office"](around:300,${lat},${lng});
    node["boundary"](around:300,${lat},${lng});
    way["boundary"](around:300,${lat},${lng});
    relation["boundary"](around:300,${lat},${lng});
    node["place"](around:300,${lat},${lng});
    way["place"](around:300,${lat},${lng});
    relation["place"](around:300,${lat},${lng});
    node["historic"](around:300,${lat},${lng});
    way["historic"](around:300,${lat},${lng});
    relation["historic"](around:300,${lat},${lng});
  );out geom;`;

const pointToSegmentDistanceMeters = (point, a, b) => {
  const latFactor = 111132.92 - 559.82 * Math.cos(2 * toRadians(point.lat)) + 1.175 * Math.cos(4 * toRadians(point.lat));
  const lngFactor = 111412.84 * Math.cos(toRadians(point.lat)) - 93.5 * Math.cos(3 * toRadians(point.lat));
  const ax = (a.lng - point.lng) * lngFactor;
  const ay = (a.lat - point.lat) * latFactor;
  const bx = (b.lng - point.lng) * lngFactor;
  const by = (b.lat - point.lat) * latFactor;
  const abx = bx - ax;
  const aby = by - ay;
  const abLen2 = abx * abx + aby * aby;
  if (abLen2 === 0) {
    return Math.sqrt(ax * ax + ay * ay);
  }
  const t = Math.max(0, Math.min(1, -(ax * abx + ay * aby) / abLen2));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.sqrt(cx * cx + cy * cy);
};

const pointPolygonDistance = (point, polygon) => {
  if (pointInPolygon(point, polygon)) return 0;
  let minDist = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    minDist = Math.min(minDist, pointToSegmentDistanceMeters(point, a, b));
  }
  return minDist;
};

const deleteObjectFromBackend = async (id) => {
  try {
    await axios.delete(`http://localhost:5000/api/objects/${id}`);
  } catch (error) {
    console.error('Failed to delete object from backend', error);
  }
};

const createObjectInBackend = async (object) => {
  try {
    const payload = {
      ...object,
      points: JSON.stringify(object.points),
      center: JSON.stringify(object.center),
      details: JSON.stringify(object.details),
    };
    const response = await axios.post('http://localhost:5000/api/objects', payload);
    return response.data.id;
  } catch (error) {
    console.error('Failed to create object in backend', error);
    return null;
  }
};

const isNumericId = (value) => String(value).match(/^\d+$/);

const reverseGeocode = async (lat, lng) => {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.display_name || data.name || null;
  } catch (error) {
    console.error('Reverse geocode error', error);
    return null;
  }
};

function App() {
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [buildingShape, setBuildingShape] = useState(null);
  const [objects, setObjects] = useState([]);
  const [selectedObjectId, setSelectedObjectId] = useState(null);
  const [activeTool, setActiveTool] = useState('select');
  const [measurePoints, setMeasurePoints] = useState([]);
  const [distanceMeters, setDistanceMeters] = useState(null);
  const [statusNote, setStatusNote] = useState('Click Select Location to begin.');
  const [locationError, setLocationError] = useState(null);
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [isFetchingBuilding, setIsFetchingBuilding] = useState(false);
  const [shapeMovable, setShapeMovable] = useState(false);
  const [objectUpdateError, setObjectUpdateError] = useState(null);
  const [noteText, setNoteText] = useState('');
  const dragStartCenterRef = useRef(null);

  const selectedObject = useMemo(() => {
    const found = objects.find((obj) => obj.id === selectedObjectId);
    return found || buildingShape || null;
  }, [objects, selectedObjectId, buildingShape]);

  const parseNumber = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const formatNumber = (value, digits = 6) => {
    const num = parseNumber(value);
    return num !== undefined ? num.toFixed(digits) : '-';
  };

  const isValidLatLngPoint = (point) => {
    const lat = parseNumber(point?.lat);
    const lng = parseNumber(point?.lng);
    return lat !== undefined && lng !== undefined;
  };

  const validSelectedObjectPoints = useMemo(
    () => (selectedObject?.points || []).filter(isValidLatLngPoint).map((point) => ({
      ...point,
      lat: parseNumber(point.lat),
      lng: parseNumber(point.lng),
    })),
    [selectedObject]
  );

  const selectedObjectCenter = useMemo(() => {
    if (!selectedObject) return null;
    const center = selectedObject.center && isValidLatLngPoint(selectedObject.center)
      ? { lat: parseNumber(selectedObject.center.lat), lng: parseNumber(selectedObject.center.lng) }
      : getPolygonCentroid(validSelectedObjectPoints);
    return center && isValidLatLngPoint(center) ? center : null;
  }, [selectedObject, validSelectedObjectPoints]);

  const dragHandleIcon = L.divIcon({
    className: 'drag-handle-icon',
    html: `<div style="background:#2563eb;color:#fff;padding:4px 8px;border-radius:12px;font-size:11px;font-weight:600;white-space:nowrap;">Drag</div>`,
    iconSize: [48, 24],
    iconAnchor: [24, 12],
  });

  const normalizeBackendObject = (obj) => {
    const normalized = { ...obj };
    try {
      normalized.points = typeof obj.points === 'string' ? JSON.parse(obj.points) : obj.points;
    } catch {
      normalized.points = obj.points;
    }
    try {
      normalized.center = typeof obj.center === 'string' ? JSON.parse(obj.center) : obj.center;
    } catch {
      normalized.center = obj.center;
    }
    try {
      normalized.details = typeof obj.details === 'string' ? JSON.parse(obj.details) : obj.details;
    } catch {
      normalized.details = obj.details;
    }
    return normalized;
  };

  useEffect(() => {
    if (buildingShape) {
      setObjects((prev) => {
        const exists = prev.some((obj) => obj.id === buildingShape.id);
        if (exists) {
          return prev.map((obj) => (obj.id === buildingShape.id ? buildingShape : obj));
        }
        return [...prev, buildingShape];
      });
    }
  }, [buildingShape]);

  const clearPreviousSelection = () => {
    setBuildingShape(null);
    setSelectedObjectId(null);
    setLocationError(null);
    setDistanceMeters(null);
    setMeasurePoints([]);
    setShapeMovable(false);
  };

  const fetchBuildingForClick = async (latlng) => {
    setLocationError(null);
    setIsFetchingBuilding(true);
    setStatusNote('Detecting map feature at clicked location...');

    try {
      const query = buildOverpassQuery(latlng.lat, latlng.lng);
      const response = await axios.get(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`);
      const elements = response.data.elements || [];
      const selectedElement = selectFeatureElement(elements, latlng);
      if (!selectedElement) {
        setLocationError('No nearby feature found. Try clicking directly on a park, school, building, or other mapped area.');
        setStatusNote('No feature selected. Click again on the map near the area you want.');
        return;
      }

      const points = getElementPoints(selectedElement);
      if (points.length < 3) {
        setLocationError('Detected feature does not have enough geometry points to build a shape.');
        return;
      }

      const shapeType = isRectangleShape(points)
        ? 'rectangle'
        : isCircleLike(points)
          ? 'circle'
          : 'polygon';
      const center = getPolygonCentroid(points);
      const radius =
        shapeType === 'circle' && center
          ? points.reduce((sum, pt) => sum + getDistanceMeters(center, pt), 0) / points.length
          : undefined;

      const reverseName = await reverseGeocode(latlng.lat, latlng.lng);
      const featureType = getFeatureTypeFromTags(selectedElement.tags);
      const displayName = reverseName || getFeatureDisplayName(selectedElement.tags, `Feature ${selectedElement.id}`);

      const initialShape = {
        name: displayName,
        type: shapeType,
        featureType,
        points,
        center,
        radius,
        source: 'osm',
        details: {
          osmType: selectedElement.type,
          osmId: selectedElement.id,
          tags: selectedElement.tags || {},
        },
      };

      const payload = {
        ...initialShape,
        points: JSON.stringify(initialShape.points),
        center: JSON.stringify(initialShape.center),
        details: JSON.stringify(initialShape.details),
      };

      let savedShape = initialShape;
      try {
        const createResponse = await axios.post('http://localhost:5000/api/objects', payload);
        savedShape = { ...initialShape, id: createResponse.data.id };
      } catch (saveError) {
        console.error('Failed to persist building object to backend', saveError);
        savedShape = { ...initialShape, id: `osm-${selectedElement.type}-${selectedElement.id}` };
      }

      setBuildingShape(savedShape);
      setSelectedObjectId(savedShape.id);
      setStatusNote(`Selected feature: ${displayName}`);
    } catch (error) {
      console.error('Overpass API error', error);
      setLocationError('Failed to fetch feature data. Please try again.');
      setStatusNote('Error loading feature data.');
    } finally {
      setIsFetchingBuilding(false);
    }
  };

  const onMapClick = async (latlng) => {
    if (activeTool === 'measure') {
      if (measurePoints.length === 0) {
        setMeasurePoints([latlng]);
        setDistanceMeters(null);
        setStatusNote('Tap a second point to measure distance.');
        return;
      }
      if (measurePoints.length === 1) {
        const first = measurePoints[0];
        const dist = getDistanceMeters(first, latlng);
        setMeasurePoints([first, latlng]);
        setDistanceMeters(dist);
        setStatusNote(`Distance measured: ${dist.toFixed(1)} meters.`);
        return;
      }
      setMeasurePoints([latlng]);
      setDistanceMeters(null);
      setStatusNote('Tap a second point to measure distance.');
      return;
    }

    setSelectedLocation(latlng);
    setMapCenter(latlng);
    setMapZoom(19);
    clearPreviousSelection();
    await fetchBuildingForClick(latlng);
  };

  const handleMeasureToggle = () => {
    if (activeTool === 'measure') {
      setActiveTool('select');
      setDistanceMeters(null);
      setMeasurePoints([]);
      setStatusNote('Distance mode disabled. Click on a building to detect it.');
    } else {
      setActiveTool('measure');
      clearPreviousSelection();
      setStatusNote('Distance measurement enabled. Tap two points on the map.');
    }
  };

  const handleLocationSelected = (coords) => {
    setSelectedLocation(coords);
    setMapCenter(coords);
    setMapZoom(18);
    setLocationPickerOpen(false);
    setStatusNote('Map is ready. Click a feature on the map to detect it.');
    clearPreviousSelection();
  };

  const handleReset = () => {
    setSelectedLocation(null);
    setMapCenter(DEFAULT_CENTER);
    setMapZoom(DEFAULT_ZOOM);
    setLocationPickerOpen(false);
    setStatusNote('Select a location to begin.');
    setLocationError(null);
    setObjects([]);
    clearPreviousSelection();
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const leftMargin = 40;
    let currentY = 60;

    doc.setFontSize(18);
    doc.text('Map Selection Export', leftMargin, currentY);
    currentY += 30;

    doc.setFontSize(12);
    const locationText = selectedLocation
      ? `Selected location: ${formatNumber(selectedLocation.lat, 6)}, ${formatNumber(selectedLocation.lng, 6)}`
      : 'Selected location: None';
    doc.text(locationText, leftMargin, currentY);
    currentY += 24;

    if (selectedObject) {
      const objectLines = [
        `Feature: ${selectedObject.name || 'Unnamed feature'}`,
        `Type: ${selectedObject.featureType || selectedObject.type || 'feature'}`,
        `Vertices: ${selectedObject.points?.length || 0}`,
      ];
      objectLines.forEach((line) => {
        doc.text(line, leftMargin, currentY);
        currentY += 18;
      });
      currentY += 8;
    }

    doc.setFontSize(14);
    doc.text('Notes:', leftMargin, currentY);
    currentY += 22;
    doc.setFontSize(12);

    const noteLines = doc.splitTextToSize(noteText || 'No notes entered.', 520);
    doc.text(noteLines, leftMargin, currentY);
    doc.save('selected-location-notes.pdf');
  };

  const updateObjectOnBackend = async (id, object) => {
    try {
      const payload = {
        ...object,
        points: JSON.stringify(object.points),
        center: JSON.stringify(object.center),
        details: JSON.stringify(object.details),
      };
      await axios.put(`http://localhost:5000/api/objects/${id}`, payload);
      setStatusNote('Object saved to backend successfully.');
      setObjectUpdateError(null);
    } catch (error) {
      console.error('Failed to update object', error);
      setObjectUpdateError('Unable to save changes to backend.');
    }
  };

  const moveSelectedShape = async (newLatLng) => {
    if (!selectedObject) return;

    const startCenter =
      dragStartCenterRef.current ||
      selectedObjectCenter ||
      getPolygonCentroid(selectedObject.points || []);
    if (!startCenter) return;

    const deltaLat = newLatLng.lat - startCenter.lat;
    const deltaLng = newLatLng.lng - startCenter.lng;
    const updatedPoints = selectedObject.points.map((pt) => ({
      ...pt,
      lat: pt.lat + deltaLat,
      lng: pt.lng + deltaLng,
    }));
    const updatedCenter = {
      lat: startCenter.lat + deltaLat,
      lng: startCenter.lng + deltaLng,
    };

    const updatedObject = {
      ...selectedObject,
      points: updatedPoints,
      center: updatedCenter,
    };

    setBuildingShape(updatedObject);
    if (selectedObject.id && String(selectedObject.id).match(/^\d+$/)) {
      await updateObjectOnBackend(selectedObject.id, updatedObject);
    }
  };

  const handleSelectedShapeDragStart = () => {
    dragStartCenterRef.current = selectedObjectCenter || getPolygonCentroid(selectedObject?.points || []);
  };

  const handleSelectedShapeDragEnd = async (event) => {
    const newLatLng = event.target.getLatLng();
    await moveSelectedShape(newLatLng);
    dragStartCenterRef.current = null;
  };

  const handleObjectDelete = async (id) => {
    if (String(id).match(/^\d+$/)) {
      await deleteObjectFromBackend(id);
    }
    setObjects((prev) => prev.filter((item) => item.id !== id));
    if (selectedObjectId === id) {
      setSelectedObjectId(null);
      setBuildingShape(null);
    }
  };

  const handleSaveSelectedObject = async () => {
    const objectToSave = selectedObject || buildingShape;
    if (!objectToSave) return;

    if (objectToSave.id && String(objectToSave.id).match(/^\d+$/)) {
      await updateObjectOnBackend(objectToSave.id, objectToSave);
      return;
    }

    const savedId = await createObjectInBackend(objectToSave);
    if (savedId) {
      const updated = { ...objectToSave, id: savedId };
      if (selectedObject && selectedObject.id === objectToSave.id) {
        setSelectedObjectId(savedId);
      }
      setBuildingShape(updated);
      setSelectedObjectId(savedId);
    }
  };

  const handleToggleMovable = () => {
    setShapeMovable((prev) => {
      const next = !prev;
      setStatusNote(next ? 'Shape is now movable. Drag the marker to reposition.' : 'Shape is now locked in place.');
      return next;
    });
  };

  return (
    <div className="app-container">
      <div className="toolbar">
        <button onClick={() => setLocationPickerOpen(true)}>Select Location</button>
        <button onClick={handleMeasureToggle} className={activeTool === 'measure' ? 'active-tool' : ''}>
          {activeTool === 'measure' ? 'Exit Distance Mode' : 'Distance Measurement'}
        </button>
        <button onClick={handleReset} disabled={!selectedLocation && !buildingShape && measurePoints.length === 0}>
          Reset
        </button>
        <button onClick={handleExportPdf} disabled={!selectedLocation}>
          Export PDF
        </button>
        <div className="toolbar-info">
          {selectedLocation ? `Selected slot: ${formatNumber(selectedLocation.lat, 5)}, ${formatNumber(selectedLocation.lng, 5)}` : 'No location selected'}
          {Number.isFinite(distanceMeters) ? ` | Distance: ${distanceMeters.toFixed(1)} m` : ''}
        </div>
      </div>

      <div className="main-content">
        <div className="canvas-wrapper">
          <div className="panel card" style={{ padding: 0, height: '100%' }}>
            <div className="panel-header">Map View</div>
            <div style={{ height: '680px', width: '100%' }}>
              <MapContainer center={mapCenter} zoom={mapZoom} scrollWheelZoom style={{ width: '100%', height: '100%' }}>
                <MapViewUpdater center={mapCenter} zoom={mapZoom} />
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapClickHandler onMapClick={onMapClick} />
                {selectedLocation && (
                  <Marker position={[selectedLocation.lat, selectedLocation.lng]}>
                    <Popup>Selected location</Popup>
                  </Marker>
                )}
                {selectedObject && selectedObject.type !== 'circle' && validSelectedObjectPoints.length > 0 && (
                  <Polygon
                    positions={validSelectedObjectPoints.map((point) => [point.lat, point.lng])}
                    pathOptions={{ color: '#2563eb', weight: 3, opacity: 0.85 }}
                  />
                )}
                {selectedObject && selectedObject.type === 'circle' && selectedObject.center && (
                  <Circle
                    center={[selectedObject.center.lat, selectedObject.center.lng]}
                    radius={selectedObject.radius || 10}
                    pathOptions={{ color: '#16a34a', weight: 3, opacity: 0.8, fillOpacity: 0.15 }}
                  />
                )}
                {validSelectedObjectPoints.map((point) => (
                  <Marker
                    key={point.label}
                    position={[point.lat, point.lng]}
                    icon={L.divIcon({
                      className: 'point-label-icon',
                      html: `<div class="point-label">${point.label}</div>`,
                      iconSize: [34, 24],
                      iconAnchor: [17, 12],
                    })}
                  >
                    <Popup>
                      {point.label}: {formatNumber(point.lat, 6)}, {formatNumber(point.lng, 6)}
                    </Popup>
                  </Marker>
                ))}
                {shapeMovable && selectedObjectCenter && (
                  <Marker
                    position={[selectedObjectCenter.lat, selectedObjectCenter.lng]}
                    draggable
                    icon={dragHandleIcon}
                    eventHandlers={{
                      dragstart: handleSelectedShapeDragStart,
                      dragend: handleSelectedShapeDragEnd,
                    }}
                  >
                    <Popup>Drag this handle to move the selected shape.</Popup>
                  </Marker>
                )}
                {measurePoints.map((point, index) => (
                  <Marker key={`measure-${index}`} position={[point.lat, point.lng]}>
                    <Popup>{`Distance point ${index + 1}`}</Popup>
                  </Marker>
                ))}
                {measurePoints.length === 2 && (
                  <Polyline
                    positions={measurePoints.map((point) => [point.lat, point.lng])}
                    pathOptions={{ color: '#ef4444', weight: 3, dashArray: '6 8' }}
                  />
                )}
              </MapContainer>
            </div>
          </div>
        </div>

        <div className="side-panel">
          <NotesPanel notes={noteText} setNotes={setNoteText} />

          <div className="panel card">
            <div className="panel-header">Workflow</div>
            <p>Select a location from the menu bar, then click a feature on the map to detect its shape and type.</p>
            {selectedLocation ? (
              <div className="location-summary">
                <strong>Initial location picked:</strong> {formatNumber(selectedLocation.lat, 5)}, {formatNumber(selectedLocation.lng, 5)}
              </div>
            ) : (
              <div className="location-summary">Location is not selected yet.</div>
            )}
            {isFetchingBuilding && <div className="status-note">Detecting feature from OpenStreetMap...</div>}
            {locationError && <div className="status-error">{locationError}</div>}
            {statusNote && !isFetchingBuilding && !locationError && (
              <div className="status-note">{statusNote}</div>
            )}
            <div className="location-controls">
              <button className="secondary-button" onClick={handleReset}>
                Reset Selection
              </button>
            </div>
          </div>

          {selectedObject && (
            <div className="panel card shape-details-panel">
              <div className="panel-header">Selected Feature Details</div>
              <div className="location-summary"><strong>Name:</strong> {selectedObject.name}</div>
              <div className="location-summary"><strong>Feature type:</strong> {selectedObject.featureType || 'feature'}</div>
              <div className="location-summary"><strong>Shape type:</strong> {selectedObject.type}</div>
              <div className="location-summary"><strong>Vertices:</strong> {selectedObject.points?.length || 0}</div>
              {selectedObject.details?.osmType && (
                <div className="location-count">
                  <strong>OSM:</strong> {selectedObject.details.osmType} {selectedObject.details.osmId}
                </div>
              )}
              <div className="location-summary object-actions">
                <button type="button" onClick={handleToggleMovable}>
                  {shapeMovable ? 'Lock shape' : 'Make shape movable'}
                </button>
                <button type="button" onClick={handleSaveSelectedObject}>
                  Save object
                </button>
              </div>
              {shapeMovable && selectedObjectCenter && (
                <div className="location-summary">Drag the marker on the map to reposition this feature.</div>
              )}
              {objectUpdateError && <div className="status-error">{objectUpdateError}</div>}
            </div>
          )}

          {selectedObject && (
            <div className="panel card object-table-panel">
              <div className="panel-header">Backend Object Info</div>
              <table className="object-info-table">
                <tbody>
                  <tr>
                    <td>ID</td>
                    <td>{selectedObject.id}</td>
                  </tr>
                  <tr>
                    <td>Name</td>
                    <td>{selectedObject.name}</td>
                  </tr>
                  <tr>
                    <td>Type</td>
                    <td>{selectedObject.type}</td>
                  </tr>
                  <tr>
                    <td>Source</td>
                    <td>{selectedObject.source}</td>
                  </tr>
                  <tr>
                    <td>OSM Type</td>
                    <td>{selectedObject.details?.osmType || '-'}</td>
                  </tr>
                  <tr>
                    <td>OSM ID</td>
                    <td>{selectedObject.details?.osmId || '-'}</td>
                  </tr>
                  <tr>
                    <td>Point count</td>
                    <td>{selectedObject.points?.length || 0}</td>
                  </tr>
                  <tr>
                    <td>Center</td>
                    <td>{selectedObject.center ? `${formatNumber(selectedObject.center.lat, 6)}, ${formatNumber(selectedObject.center.lng, 6)}` : '-'}</td>
                  </tr>
                  <tr>
                    <td>Radius</td>
                    <td>{selectedObject.radius !== undefined ? `${formatNumber(selectedObject.radius, 1)} m` : '-'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <ObjectsList objects={objects} selectedId={selectedObjectId} onSelect={setSelectedObjectId} onDelete={handleObjectDelete} />
        </div>
      </div>

      {locationPickerOpen && (
        <div className="location-picker-overlay">
          <div className="location-picker-modal">
            <LocationSelector
              initialLocation={selectedLocation}
              onSelect={handleLocationSelected}
              onClose={() => setLocationPickerOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
