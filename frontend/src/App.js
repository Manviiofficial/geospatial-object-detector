import React, { useEffect, useRef, useState } from 'react';
import './App.css';
import ImageCanvas from './components/ImageCanvas';
import NotesPanel from './components/NotesPanel';
import ObjectsList from './components/ObjectsList';
import axios from 'axios';
import LocationSelector from './components/LocationSelector';

function App() {
  const [imageFile, setImageFile] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [objects, setObjects] = useState([]);
  const [selectedObjectId, setSelectedObjectId] = useState(null);
  const [activeTool, setActiveTool] = useState('select');
  const [pendingImageClickPoint, setPendingImageClickPoint] = useState(null);
  const [measurePoints, setMeasurePoints] = useState([]);
  const [measureDistance, setMeasureDistance] = useState(null);

  const [noteText, setNoteText] = useState('');
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [isFetchingBuildings, setIsFetchingBuildings] = useState(false);
  const [locationError, setLocationError] = useState(null);

  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);

  const selectedObject = objects.find((obj) => obj.id === selectedObjectId);

  const getObjectCenter = (obj) => {
    if (!obj.points || obj.points.length === 0) return null;
    const x = obj.points.reduce((sum, p) => sum + p.x, 0) / obj.points.length;
    const y = obj.points.reduce((sum, p) => sum + p.y, 0) / obj.points.length;
    return { x, y };
  };

  const selectNearestObject = (point, candidates) => {
    let best = null;
    let bestDistance = Infinity;
    candidates.forEach((obj) => {
      const center = getObjectCenter(obj);
      if (!center) return;
      const distance = Math.hypot(point.x - center.x, point.y - center.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = obj;
      }
    });
    return best;
  };

  const formatObjectPayload = (objectData) => {
    const payload = { ...objectData };
    if (payload.points !== undefined) payload.points = JSON.stringify(payload.points);
    if (payload.location !== undefined) payload.location = JSON.stringify(payload.location);
    if (payload.details !== undefined) payload.details = JSON.stringify(payload.details);
    return payload;
  };

  const updateObject = async (id, changes) => {
    setObjects((prev) => prev.map((obj) => (obj.id === id ? { ...obj, ...changes } : obj)));
    try {
      await axios.put(`http://localhost:5000/api/objects/${id}`, formatObjectPayload(changes));
    } catch (error) {
      console.error('Update object error', error);
    }
  };

  const buildShapesFromOverpass = (elements, width, height) => {
    const allPoints = elements.flatMap((el) =>
      (el.geometry || []).map((pt) => ({ lat: pt.lat, lon: pt.lon }))
    );
    if (allPoints.length === 0) return [];

    const minLat = Math.min(...allPoints.map((p) => p.lat));
    const maxLat = Math.max(...allPoints.map((p) => p.lat));
    const minLng = Math.min(...allPoints.map((p) => p.lon));
    const maxLng = Math.max(...allPoints.map((p) => p.lon));
    const latDelta = Math.max(maxLat - minLat, 0.00005);
    const lngDelta = Math.max(maxLng - minLng, 0.00005);

    return elements
      .map((el, index) => {
        const geometry = el.geometry || [];
        if (geometry.length < 3) return null;

        const points = geometry.map((pt) => ({
          x: ((pt.lon - minLng) / lngDelta) * width,
          y: ((maxLat - pt.lat) / latDelta) * height,
        }));

        if (points.length < 3) return null;

        const simplified = points.length > 12 ? points.filter((_, idx) => idx % 2 === 0) : points;
        const left = Math.min(...simplified.map((p) => p.x));
        const top = Math.min(...simplified.map((p) => p.y));
        const right = Math.max(...simplified.map((p) => p.x));
        const bottom = Math.max(...simplified.map((p) => p.y));

        return {
          id: `osm-${el.type}-${el.id}-${index}`,
          name: el.tags?.name || `Building ${el.id}`,
          type: 'polygon',
          points: simplified,
          location: { left, top, right, bottom },
          movable: 0,
          details: {
            source: 'osm',
            osmType: el.type,
            osmId: el.id,
            tags: el.tags || {},
          },
        };
      })
      .filter(Boolean);
  };

  const fetchBuildings = async (coords) => {
    if (!coords) return;
    setLocationError(null);
    setIsFetchingBuildings(true);

    try {
      const canvasElement = canvasRef.current?.getCanvasElement();
      const width = canvasElement?.width || 800;
      const height = canvasElement?.height || 500;

      const query = `[out:json][timeout:20];(way["building"](around:400,${coords.lat},${coords.lng});relation["building"](around:400,${coords.lat},${coords.lng}););out body geom;`;
      const response = await axios.get(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`);

      const shapes = buildShapesFromOverpass(response.data.elements || [], width, height);
      const persistedShapes = [];

      for (const shape of shapes) {
        try {
          const res = await axios.post('http://localhost:5000/api/objects', formatObjectPayload(shape));
          persistedShapes.push({ ...shape, id: res.data.id });
        } catch (err) {
          console.error('Failed to persist shape', err);
          persistedShapes.push(shape);
        }
      }

      setObjects((prev) => {
        const newObjects = [...prev.filter((obj) => obj.details?.source !== 'osm'), ...persistedShapes];

        if (pendingImageClickPoint) {
          const nearest = selectNearestObject(pendingImageClickPoint, persistedShapes);
          if (nearest) {
            setSelectedObjectId(nearest.id);
          }
          setPendingImageClickPoint(null);
        }

        return newObjects;
      });

      if (shapes.length === 0) {
        setLocationError('No nearby buildings found for this location. Try another point on the map.');
      }
    } catch (error) {
      console.error('Fetch buildings error', error);
      setLocationError('Failed to load building shapes. Please try again.');
      setPendingImageClickPoint(null);
    } finally {
      setIsFetchingBuildings(false);
    }
  };

  const handleLocationSelected = async (coords) => {
    setSelectedLocation(coords);
    setLocationPickerOpen(false);
    await fetchBuildings(coords);
  };

  const fetchObjects = async () => {
    try {
      const response = await axios.get('http://localhost:5000/api/objects');
      const normalized = response.data.map((obj) => ({
        ...obj,
        points: obj.points ? JSON.parse(obj.points) : [],
        location: obj.location ? JSON.parse(obj.location) : null,
        details: obj.details ? JSON.parse(obj.details) : {},
        movable: Number(obj.movable) === 1 ? 1 : 0,
      }));
      setObjects(normalized);
    } catch (error) {
      console.error('Error loading objects', error);
    }
  };

  useEffect(() => {
    fetchObjects();
  }, []);

  const openFileDialog = () => fileInputRef.current?.click();

  const handleImageSelected = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setMeasurePoints([]);
    setMeasureDistance(null);
    setSelectedObjectId(null);
  };

  const onCanvasClick = async (point) => {
    if (activeTool === 'measure') {
      if (measurePoints.length < 1) {
        setMeasurePoints([point]);
        setMeasureDistance(null);
      } else if (measurePoints.length === 1) {
        const first = measurePoints[0];
        const dist = Math.hypot(point.x - first.x, point.y - first.y);
        setMeasurePoints([first, point]);
        setMeasureDistance(dist);
      } else {
        setMeasurePoints([point]);
        setMeasureDistance(null);
      }
      return;
    }

    const hit = findHitObject(point);
    if (hit) {
      setSelectedObjectId(hit.id);
      return;
    }

    if (!selectedLocation) {
      setLocationPickerOpen(true);
      return;
    }

    const osmObjects = objects.filter((o) => {
      return o.details?.source === 'osm' || o.id?.toString().startsWith('osm-');
    });
    if (osmObjects.length === 0) {
      setPendingImageClickPoint(point);
      await fetchBuildings(selectedLocation);
      return;
    }

    const nearest = selectNearestObject(point, osmObjects);
    if (nearest) {
      setSelectedObjectId(nearest.id);
    } else {
      setSelectedObjectId(null);
    }
  };

  const findHitObject = (p) => {
    for (let i = objects.length - 1; i >= 0; i--) {
      const obj = objects[i];
      if (!obj.points?.length) continue;
      if (obj.type === 'circle') {
        const center = obj.points[0];
        const r = Math.hypot(obj.points[1].x - center.x, obj.points[1].y - center.y);
        if (Math.hypot(p.x - center.x, p.y - center.y) <= r + 8) return obj;
      } else {
        let inside = false;
        const pts = obj.points;
        for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) {
          const xi = pts[j].x;
          const yi = pts[j].y;
          const xk = pts[k].x;
          const yk = pts[k].y;
          const intersect = ((yi > p.y) !== (yk > p.y)) &&
            (p.x < ((xk - xi) * (p.y - yi)) / (yk - yi + Number.EPSILON) + xi);
          if (intersect) inside = !inside;
        }
        if (inside) return obj;
      }
    }
    return null;
  };

  const getBounds = (pts) => ({
    left: Math.min(...pts.map((p) => p.x)),
    top: Math.min(...pts.map((p) => p.y)),
    right: Math.max(...pts.map((p) => p.x)),
    bottom: Math.max(...pts.map((p) => p.y)),
  });

  const deleteShape = async (id) => {
    try {
      await axios.delete(`http://localhost:5000/api/objects/${id}`);
      setObjects((prev) => prev.filter((o) => o.id !== id));
      if (selectedObjectId === id) setSelectedObjectId(null);
    } catch (error) {
      console.error('Delete shape error', error);
    }
  };

  const updateShapePosition = async (id, dx, dy) => {
    const objectToMove = objects.find((o) => o.id === id);
    if (!objectToMove || objectToMove.movable !== 1) return;
    const updatedPoints = objectToMove.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    const updatedLocation = getBounds(updatedPoints);
    updateObject(id, { points: updatedPoints, location: updatedLocation });
  };

  const handleSelectedObjectNameChange = (value) => {
    if (!selectedObject) return;
    updateObject(selectedObject.id, { name: value });
  };

  const handleSelectedObjectDescriptionChange = (value) => {
    if (!selectedObject) return;
    updateObject(selectedObject.id, { details: { ...selectedObject.details, description: value } });
  };

  const handleSelectedObjectMovableChange = (movable) => {
    if (!selectedObject) return;
    updateObject(selectedObject.id, { movable: movable ? 1 : 0 });
  };

  const onObjectListClick = (id) => {
    setSelectedObjectId(id);
  };

  const osmShapeCount = objects.filter((obj) => obj.id?.toString().startsWith('osm-')).length;

  return (
    <div className="app-container">
      <div className="toolbar">
        <button onClick={openFileDialog}>Upload Image</button>
        <button
          onClick={() => {
            if (activeTool === 'measure') {
              setActiveTool('select');
              setMeasurePoints([]);
              setMeasureDistance(null);
            } else {
              setActiveTool('measure');
              setSelectedObjectId(null);
            }
          }}
          disabled={!imageFile}
          className={activeTool === 'measure' ? 'active-tool' : ''}
        >
          {activeTool === 'measure' ? 'Exit Distance Mode' : 'Distance Measurement'}
        </button>
        <button onClick={() => setZoom((prev) => Math.min(3, prev + 0.1))}>Zoom In</button>
        <button onClick={() => setZoom((prev) => Math.max(0.2, prev - 0.1))}>Zoom Out</button>
        <button
          onClick={() => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const dataURL = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.download = 'annotated-image.png';
            link.href = dataURL;
            link.click();
          }}
        >
          Export PNG
        </button>
        <div className="toolbar-info">
          Zoom: {(zoom * 100).toFixed(0)}%
          {measureDistance ? ` | Distance: ${measureDistance}px` : ''}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleImageSelected}
      />

      <div className="main-content">
        <ImageCanvas
          ref={canvasRef}
          imageFile={imageFile}
          zoom={zoom}
          activeTool={activeTool}
          objects={objects}
          selectedObjectId={selectedObjectId}
          measurePoints={measurePoints}
          onCanvasClick={onCanvasClick}
          onObjectMove={updateShapePosition}
          onObjectSelect={setSelectedObjectId}
        />

        <div className="side-panel">
          <NotesPanel notes={noteText} setNotes={setNoteText} />
          <div className="panel card location-panel">
            <div className="panel-header">Location</div>
            <p>{imageFile ? 'Pick an approximate real map location to fetch nearby building shapes.' : 'Upload an image before selecting a location.'}</p>
            <button onClick={() => setLocationPickerOpen(true)} disabled={!imageFile}>Select Location</button>
            {selectedLocation && (
              <>
                <div className="location-summary"><strong>Coordinates:</strong> {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}</div>
                <div className="location-count"><strong>Buildings loaded:</strong> {osmShapeCount}</div>
              </>
            )}
            {isFetchingBuildings && <div className="status-note">Fetching building shapes from OpenStreetMap...</div>}
            {locationError && <div className="status-error">{locationError}</div>}
            {selectedLocation && !isFetchingBuildings && (
              <div className="location-controls">
                <button className="secondary-button" onClick={() => fetchBuildings(selectedLocation)}>Refetch Buildings</button>
                <button className="secondary-button" onClick={() => setLocationPickerOpen(true)}>Pick Another Location</button>
              </div>
            )}
          </div>

          {locationPickerOpen && (
            <LocationSelector initialLocation={selectedLocation} onSelect={handleLocationSelected} onClose={() => setLocationPickerOpen(false)} />
          )}

          {selectedObject && (
            <div className="panel card shape-details-panel">
              <div className="panel-header">Selected Shape Details</div>
              <label className="detail-label">
                Name
                <input type="text" value={selectedObject.name || ''} onChange={(e) => handleSelectedObjectNameChange(e.target.value)} />
              </label>
              <label className="detail-label">
                Movement
                <div className="movement-buttons">
                  <button className={selectedObject.movable === 1 ? 'active' : ''} type="button" onClick={() => handleSelectedObjectMovableChange(true)}>Movable</button>
                  <button className={selectedObject.movable === 0 ? 'active' : ''} type="button" onClick={() => handleSelectedObjectMovableChange(false)}>Fixed</button>
                </div>
              </label>
              <label className="detail-label">
                Description
                <textarea value={selectedObject.details?.description || ''} onChange={(e) => handleSelectedObjectDescriptionChange(e.target.value)} />
              </label>
              {selectedObject.location && (
                <div className="shape-location-summary"><strong>Bounds:</strong> left {selectedObject.location.left.toFixed(1)}, top {selectedObject.location.top.toFixed(1)}, right {selectedObject.location.right.toFixed(1)}, bottom {selectedObject.location.bottom.toFixed(1)}</div>
              )}
              {selectedObject.details?.source && (
                <div className="shape-source"><strong>Source:</strong> {selectedObject.details.source} {selectedObject.details.osmType ? `• ${selectedObject.details.osmType}` : ''} {selectedObject.details.osmId ? `• ${selectedObject.details.osmId}` : ''}</div>
              )}
            </div>
          )}

          <ObjectsList objects={objects} selectedId={selectedObjectId} onSelect={onObjectListClick} onDelete={deleteShape} />
        </div>
      </div>
    </div>
  );
}

export default App;
