import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';

const SHAPE_TYPES = ['polygon', 'triangle', 'circle'];

const ImageCanvas = React.forwardRef(({
  imageFile,
  zoom,
  activeTool,
  drawingPoints,
  objects,
  selectedObjectId,
  measurePoints,
  onCanvasClick,
  onObjectMove,
  onObjectSelect,
  onAutoDetect,
}, ref) => {
  const canvasRef = useRef(null);
  const [imageElement, setImageElement] = useState(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 500 });
  const dragState = useRef({ active: false, start: null, targetId: null });

  useImperativeHandle(ref, () => ({
    toDataURL: (format = 'image/png') => canvasRef.current?.toDataURL(format),
    getImageData: (x = 0, y = 0, width = canvasRef.current?.width, height = canvasRef.current?.height) => {
      if (!canvasRef.current) return null;
      const ctx = canvasRef.current.getContext('2d');
      return ctx.getImageData(x, y, width, height);
    },
    getCanvasContext: () => canvasRef.current?.getContext('2d'),
    getCanvasElement: () => canvasRef.current,
  }));

  const normalizeObjects = (objs) => objs.map((obj) => ({
    ...obj,
    points: Array.isArray(obj.points) ? obj.points : (obj.points ? JSON.parse(obj.points) : []),
  }));

  useEffect(() => {
    if (!imageFile) { 
      setImageElement(null);
      setCanvasSize({ width: 800, height: 500 });
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(imageFile);
    img.onload = () => {
      setImageElement(img);
      setCanvasSize({ width: img.width * zoom, height: img.height * zoom });
      URL.revokeObjectURL(url);
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageFile, zoom]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    canvas.width = canvasSize.width;
    canvas.height = canvasSize.height;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!imageElement) {
      ctx.font = '18px Inter, Arial';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Upload an image to start', 24, 40);
      return;
    }

    // Render the image at zoom-scaled pixel size (canvas already expanded via canvasSize)
    ctx.drawImage(imageElement, 0, 0, imageElement.width * zoom, imageElement.height * zoom);

    const scalePoint = (p) => ({ x: p.x * zoom, y: p.y * zoom });

    const drawShape = (obj, highlight = false) => {
      if (!obj.points || obj.points.length === 0) return;

      ctx.save();
      ctx.beginPath();
      const pts = obj.points;
      if (obj.type === 'circle' && pts.length >= 2) {
        const center = scalePoint(pts[0]);
        const radius = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) * zoom;
        ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      } else {
        const first = scalePoint(pts[0]);
        ctx.moveTo(first.x, first.y);
        pts.slice(1).forEach((p) => {
          const scaled = scalePoint(p);
          ctx.lineTo(scaled.x, scaled.y);
        });
        if (obj.type !== 'polyline') ctx.closePath();
      }

      ctx.strokeStyle = highlight ? '#2563eb' : (obj.type === 'triangle' ? '#f59e0b' : obj.type === 'circle' ? '#10b981' : '#f43f5e');
      ctx.lineWidth = highlight ? 4 : 2;
      ctx.stroke();

      if (highlight) {
        ctx.beginPath();
        if (obj.type === 'circle' && pts.length >= 2) {
          const center = scalePoint(pts[0]);
          const radius = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) * zoom + 10;
          ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        } else {
          const boundPts = pts.map(scalePoint);
          const minX = Math.min(...boundPts.map((p) => p.x)) - 10;
          const minY = Math.min(...boundPts.map((p) => p.y)) - 10;
          const maxX = Math.max(...boundPts.map((p) => p.x)) + 10;
          const maxY = Math.max(...boundPts.map((p) => p.y)) + 10;
          ctx.rect(minX, minY, maxX - minX, maxY - minY);
        }
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.6)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.restore();
    };

    normalizeObjects(objects).forEach((obj) => {
      drawShape(obj, obj.id === selectedObjectId);
    });

    if (drawingPoints && drawingPoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#4338ca';
      ctx.fillStyle = '#4338ca';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const firstPoint = scalePoint(drawingPoints[0]);
      ctx.moveTo(firstPoint.x, firstPoint.y);
      drawingPoints.slice(1).forEach((p) => {
        const sp = scalePoint(p);
        ctx.lineTo(sp.x, sp.y);
      });
      if (activeTool === 'polygon' || activeTool === 'triangle') {
        ctx.closePath();
      }
      ctx.stroke();

      drawingPoints.forEach((p, idx) => {
        const sp = scalePoint(p);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillText(`P${idx + 1}`, sp.x + 6, sp.y - 6);
      });
      ctx.restore();
    }

    if (measurePoints && measurePoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.fillStyle = '#ef4444';
      ctx.lineWidth = 2;
      measurePoints.forEach((p) => {
        const sp = scalePoint(p);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5, 0, 2 * Math.PI);
        ctx.fill();
      });
      if (measurePoints.length === 2) {
        const sp0 = scalePoint(measurePoints[0]);
        const sp1 = scalePoint(measurePoints[1]);
        ctx.beginPath();
        ctx.moveTo(sp0.x, sp0.y);
        ctx.lineTo(sp1.x, sp1.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [imageElement, canvasSize, zoom, objects, drawingPoints, measurePoints, selectedObjectId, activeTool]);

  const getImagePoint = (event) => {
    if (!canvasRef.current) return null;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = ((event.clientX - rect.left) * scaleX) / zoom;
    const y = ((event.clientY - rect.top) * scaleY) / zoom;
    return { x, y };
  };

  const onDown = (event) => {
    if (activeTool !== 'select') return;
    if (!objects || objects.length === 0) return;
    const point = getImagePoint(event);
    if (!point) return;

    const hit = objects.find((obj) => {
      if (!obj.points || obj.points.length === 0) return false;
      if (obj.type === 'circle') {
        const [c, b] = obj.points;
        if (!c || !b) return false;
        const r = Math.hypot(b.x - c.x, b.y - c.y);
        return Math.hypot(point.x - c.x, point.y - c.y) <= r;
      }
      // simple bounding box
      const xs = obj.points.map((p) => p.x);
      const ys = obj.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
    });

    if (hit) {
      onObjectSelect?.(hit.id);
      if (hit.movable === 1) {
        dragState.current = { active: true, start: point, targetId: hit.id };
      }
    }
  };

  const onMove = (event) => {
    if (!dragState.current.active) return;
    const point = getImagePoint(event);
    if (!point) return;

    const dx = point.x - dragState.current.start.x;
    const dy = point.y - dragState.current.start.y;
    onObjectMove?.(dragState.current.targetId, dx, dy);
    dragState.current.start = point;
  };

  const onUp = () => {
    if (dragState.current.active) {
      dragState.current = { active: false, start: null, targetId: null };
    }
  };

  const onClick = (event) => {
    const point = getImagePoint(event);
    if (!point) return;

    // Handle measurement and manual drawing tools first
    if (activeTool === 'measure' || SHAPE_TYPES.includes(activeTool)) {
      onCanvasClick?.(point);
      return;
    }

    // For select tool, check if clicking on existing objects first
    if (activeTool === 'select') {
      const obj = objects.find((o) => {
        if (!o.points || o.points.length === 0) return false;
        if (o.type === 'circle') {
          const [c, b] = o.points;
          if (!c || !b) return false;
          const r = Math.hypot(b.x - c.x, b.y - c.y);
          return Math.hypot(point.x - c.x, point.y - c.y) <= r;
        }
        let inside = false;
        for (let i = 0, j = o.points.length - 1; i < o.points.length; j = i++) {
          const xi = o.points[i].x;
          const yi = o.points[i].y;
          const xj = o.points[j].x;
          const yj = o.points[j].y;
          const intersect = ((yi > point.y) !== (yj > point.y)) &&
            (point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + Number.EPSILON) + xi);
          if (intersect) inside = !inside;
        }
        return inside;
      });
      if (obj) {
        onObjectSelect?.(obj.id);
        return;
      }
      onObjectSelect?.(null);
      return;
    }

    if (activeTool === 'detect' && imageElement && onAutoDetect) {
      try {
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d');
        tempCanvas.width = imageElement.width;
        tempCanvas.height = imageElement.height;
        tempCtx.drawImage(imageElement, 0, 0);

        const imageData = tempCtx.getImageData(0, 0, imageElement.width, imageElement.height);
        if (imageData) {
          onAutoDetect(point, imageData);
          return;
        }
      } catch (error) {
        console.error('Error getting image data for auto-detection:', error);
      }
    }
  };

  return (
    <div className="canvas-wrapper">
      <canvas
        ref={canvasRef}
        className="canvas-display"
        width={canvasSize.width}
        height={canvasSize.height}
        onMouseDown={onDown}
        onMouseMove={onMove}
        onMouseUp={onUp}
        onMouseLeave={onUp}
        onClick={onClick}
        style={{ cursor: activeTool === 'select' ? 'default' : 'crosshair' }}
      />
    </div>
  );
});

export default ImageCanvas;
