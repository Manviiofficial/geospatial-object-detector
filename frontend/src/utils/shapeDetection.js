/**
 * Shape Detection Utility
 * Detects shapes (triangle, polygon, circle) in image regions based on edge detection
 */

/**
 * Get pixel color at specific coordinates
 */
function getPixelColor(imageData, x, y) {
  const width = imageData.width;
  const height = imageData.height;

  if (x < 0 || x >= width || y < 0 || y >= height) {
    return { r: 255, g: 255, b: 255, a: 255 }; // Return white for out of bounds
  }

  const idx = (Math.round(y) * width + Math.round(x)) * 4;
  return {
    r: imageData.data[idx],
    g: imageData.data[idx + 1],
    b: imageData.data[idx + 2],
    a: imageData.data[idx + 3]
  };
}

/**
 * Convert RGB to grayscale
 */
function rgbToGray(r, g, b) {
  return r * 0.299 + g * 0.587 + b * 0.114;
}

/**
 * Check if a pixel is an edge (significant difference from background)
 */
function isEdgePixel(imageData, x, y, threshold = 30) {
  const pixel = getPixelColor(imageData, x, y);
  const gray = rgbToGray(pixel.r, pixel.g, pixel.b);

  // Check if pixel is significantly different from white background
  // White is ~255, so if gray is significantly lower, it's likely part of a shape
  return gray < (255 - threshold);
}

/**
 * Trace the boundary of a shape starting from a point
 */
function traceShapeBoundary(imageData, startX, startY, maxPoints = 30) {
  const width = imageData.width;
  const height = imageData.height;
  const points = [];
  const visited = new Set();

  // Directions for 8-connectivity search (all surrounding pixels)
  const directions = [
    { dx: 0, dy: -1 },   // north
    { dx: 1, dy: -1 },   // northeast
    { dx: 1, dy: 0 },    // east
    { dx: 1, dy: 1 },    // southeast
    { dx: 0, dy: 1 },    // south
    { dx: -1, dy: 1 },   // southwest
    { dx: -1, dy: 0 },   // west
    { dx: -1, dy: -1 }   // northwest
  ];

  // Find the first edge pixel by spiraling outward
  let currentX = startX;
  let currentY = startY;
  let found = false;

  console.log('🔍 Starting spiral search from', startX, startY);

  for (let radius = 0; radius < 50 && !found; radius++) {
    for (let angle = 0; angle < 8 && !found; angle++) {
      const testX = startX + Math.cos(angle * Math.PI / 4) * radius;
      const testY = startY + Math.sin(angle * Math.PI / 4) * radius;

      if (testX >= 0 && testX < width && testY >= 0 && testY < height) {
        if (isEdgePixel(imageData, testX, testY)) {
          currentX = testX;
          currentY = testY;
          found = true;
          console.log('✅ Found edge pixel at', testX, testY);
        }
      }
    }
  }

  if (!found) {
    console.log('❌ Could not find edge pixel near click point');
    return [];
  }

  // Trace the boundary
  const startKey = `${Math.round(currentX)},${Math.round(currentY)}`;
  visited.add(startKey);
  points.push({ x: Math.round(currentX), y: Math.round(currentY) });

  let lastDirection = 0;

  for (let i = 0; i < maxPoints - 1; i++) {
    let found = false;

    // Search in circular pattern for next edge pixel
    for (let j = 0; j < directions.length; j++) {
      const dirIndex = (lastDirection + j) % directions.length;
      const dir = directions[dirIndex];
      const nextX = currentX + dir.dx;
      const nextY = currentY + dir.dy;

      if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) continue;

      const key = `${Math.round(nextX)},${Math.round(nextY)}`;
      if (visited.has(key)) continue;

      if (isEdgePixel(imageData, nextX, nextY)) {
        visited.add(key);
        currentX = nextX;
        currentY = nextY;
        points.push({ x: Math.round(currentX), y: Math.round(currentY) });
        lastDirection = dirIndex;
        found = true;
        break;
      }
    }

    if (!found) break;

    // Check if we've returned to start (closed shape)
    if (points.length > 5 && Math.abs(currentX - points[0].x) < 3 && Math.abs(currentY - points[0].y) < 3) {
      console.log('🔄 Closed shape detected');
      break;
    }
  }

  console.log('📍 Traced boundary with', points.length, 'points');
  return points;
}

/**
 * Simplify points by removing redundant ones
 */
function simplifyPoints(points, tolerance = 5) {
  if (points.length <= 2) return points;
  
  const simplified = [points[0]];
  
  for (let i = 1; i < points.length - 1; i++) {
    const prev = simplified[simplified.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    
    // Calculate distance from current point to line between prev and next
    const dist = pointToLineDistance(prev, next, curr);
    
    if (dist > tolerance) {
      simplified.push(curr);
    }
  }
  
  simplified.push(points[points.length - 1]);
  return simplified;
}

/**
 * Calculate distance from point to line
 */
function pointToLineDistance(lineStart, lineEnd, point) {
  const numerator = Math.abs(
    (lineEnd.y - lineStart.y) * point.x -
    (lineEnd.x - lineStart.x) * point.y +
    lineEnd.x * lineStart.y -
    lineEnd.y * lineStart.x
  );
  
  const denominator = Math.sqrt(
    Math.pow(lineEnd.y - lineStart.y, 2) +
    Math.pow(lineEnd.x - lineStart.x, 2)
  );
  
  return denominator === 0 ? 0 : numerator / denominator;
}

/**
 * Detect shape type based on points
 */
function detectShapeType(points) {
  if (points.length < 3) return 'polygon';
  
  // Calculate distances from center to each point (should be roughly equal for circles)
  const centerX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const centerY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  
  const distances = points.map(p => 
    Math.sqrt(Math.pow(p.x - centerX, 2) + Math.pow(p.y - centerY, 2))
  );
  
  const avgDistance = distances.reduce((a, b) => a + b, 0) / distances.length;
  const variance = distances.reduce((sum, d) => sum + Math.pow(d - avgDistance, 2), 0) / distances.length;
  const stdDev = Math.sqrt(variance);
  
  // If distances are roughly equal, it's a circle
  if (stdDev < avgDistance * 0.2 && points.length > 6) {
    return 'circle';
  }
  
  // If it has exactly 3 main points, it's a triangle
  if (points.length === 3) {
    return 'triangle';
  }
  
  // Otherwise it's a polygon
  return 'polygon';
}

/**
 * Convert circle points to 2-point format (center and boundary point)
 */
function convertCircleToTwoPoints(points) {
  const centerX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const centerY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  
  const radius = points.reduce((sum, p) => 
    sum + Math.sqrt(Math.pow(p.x - centerX, 2) + Math.pow(p.y - centerY, 2)), 0) / points.length;
  
  return [
    { x: Math.round(centerX), y: Math.round(centerY) },
    { x: Math.round(centerX + radius), y: Math.round(centerY) }
  ];
}

/**
 * Crop a region from image data
 */
function cropImageData(imageData, centerX, centerY, size) {
  const width = imageData.width;
  const height = imageData.height;
  const halfSize = Math.floor(size / 2);

  const startX = Math.max(0, centerX - halfSize);
  const startY = Math.max(0, centerY - halfSize);
  const endX = Math.min(width, centerX + halfSize);
  const endY = Math.min(height, centerY + halfSize);

  const cropWidth = endX - startX;
  const cropHeight = endY - startY;

  const croppedData = new Uint8ClampedArray(cropWidth * cropHeight * 4);

  for (let y = 0; y < cropHeight; y++) {
    for (let x = 0; x < cropWidth; x++) {
      const srcIdx = ((startY + y) * width + (startX + x)) * 4;
      const dstIdx = (y * cropWidth + x) * 4;

      croppedData[dstIdx] = imageData.data[srcIdx];     // R
      croppedData[dstIdx + 1] = imageData.data[srcIdx + 1]; // G
      croppedData[dstIdx + 2] = imageData.data[srcIdx + 2]; // B
      croppedData[dstIdx + 3] = imageData.data[srcIdx + 3]; // A
    }
  }

  return {
    data: croppedData,
    width: cropWidth,
    height: cropHeight,
    offsetX: startX,
    offsetY: startY
  };
}

/**
 * Convert image data to grayscale
 */
function convertToGrayscale(imageData) {
  const grayData = new Uint8ClampedArray(imageData.width * imageData.height);

  for (let i = 0; i < imageData.data.length; i += 4) {
    const r = imageData.data[i];
    const g = imageData.data[i + 1];
    const b = imageData.data[i + 2];
    const gray = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
    grayData[i / 4] = gray;
  }

  return {
    data: grayData,
    width: imageData.width,
    height: imageData.height
  };
}

/**
 * Apply simple edge detection (Sobel-like)
 */
function detectEdges(grayData) {
  const width = grayData.width;
  const height = grayData.height;
  const edges = new Uint8ClampedArray(width * height);

  const sobelX = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const sobelY = [-1, -2, -1, 0, 0, 0, 1, 2, 1];

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let gx = 0, gy = 0;

      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const idx = (y + ky) * width + (x + kx);
          const kernelIdx = (ky + 1) * 3 + (kx + 1);
          const pixel = grayData.data[idx];

          gx += pixel * sobelX[kernelIdx];
          gy += pixel * sobelY[kernelIdx];
        }
      }

      const magnitude = Math.sqrt(gx * gx + gy * gy);
      edges[y * width + x] = magnitude > 50 ? 255 : 0; // Threshold
    }
  }

  return {
    data: edges,
    width: width,
    height: height
  };
}

/**
 * Find contours using flood fill
 */
function findContours(edgeData) {
  const width = edgeData.width;
  const height = edgeData.height;
  const visited = new Set();
  const contours = [];

  function floodFill(x, y, contour) {
    const stack = [{x, y}];
    const key = `${x},${y}`;

    if (visited.has(key) || edgeData.data[y * width + x] === 0) return;

    visited.add(key);
    contour.push({x, y});

    while (stack.length > 0) {
      const {x: cx, y: cy} = stack.pop();

      // Check 8-connected neighbors
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;

          const nx = cx + dx;
          const ny = cy + dy;

          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const nkey = `${nx},${ny}`;
            if (!visited.has(nkey) && edgeData.data[ny * width + nx] > 0) {
              visited.add(nkey);
              stack.push({x: nx, y: ny});
              contour.push({x: nx, y: ny});
            }
          }
        }
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (edgeData.data[y * width + x] > 0) {
        const key = `${x},${y}`;
        if (!visited.has(key)) {
          const contour = [];
          floodFill(x, y, contour);
          if (contour.length > 10) { // Minimum contour size
            contours.push(contour);
          }
        }
      }
    }
  }

  return contours;
}

/**
 * Classify shape based on contour properties
 */
function classifyShape(contour) {
  if (contour.length < 10) return null;

  // Calculate bounding box
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  contour.forEach(p => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });

  const width = maxX - minX;
  const height = maxY - minY;
  const aspectRatio = width / height;

  // Calculate center and average radius (for circle detection)
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const distances = contour.map(p =>
    Math.sqrt((p.x - centerX) ** 2 + (p.y - centerY) ** 2)
  );
  const avgRadius = distances.reduce((a, b) => a + b, 0) / distances.length;
  const radiusVariance = distances.reduce((sum, d) => sum + (d - avgRadius) ** 2, 0) / distances.length;

  // Circle detection: low radius variance and roughly square aspect ratio
  if (radiusVariance < avgRadius * 0.3 && aspectRatio > 0.7 && aspectRatio < 1.3) {
    return {
      type: 'circle',
      center: {x: centerX, y: centerY},
      radius: avgRadius,
      confidence: Math.max(0, 1 - radiusVariance / (avgRadius * 0.5))
    };
  }

  // Rectangle detection: check if contour forms roughly 4 corners
  const corners = findCorners(contour);
  if (corners.length === 4) {
    return {
      type: 'rectangle',
      corners: corners,
      confidence: 0.8
    };
  }

  // Default to polygon
  return {
    type: 'polygon',
    points: contour,
    confidence: 0.6
  };
}

/**
 * Find corners in a contour (simplified)
 */
function findCorners(contour) {
  if (contour.length < 4) return [];

  const corners = [];
  const threshold = 10; // Minimum angle change for corner

  for (let i = 1; i < contour.length - 1; i++) {
    const prev = contour[i - 1];
    const curr = contour[i];
    const next = contour[i + 1];

    // Calculate vectors
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    // Calculate angle between vectors
    const dot = v1x * v2x + v1y * v2y;
    const mag1 = Math.sqrt(v1x * v1x + v1y * v1y);
    const mag2 = Math.sqrt(v2x * v2x + v2y * v2y);

    if (mag1 > 0 && mag2 > 0) {
      const cosAngle = dot / (mag1 * mag2);
      const angle = Math.acos(Math.max(-1, Math.min(1, cosAngle))) * 180 / Math.PI;

      if (angle < 180 - threshold) { // Sharp corner
        corners.push(curr);
      }
    }
  }

  // Return up to 4 most distinct corners
  return corners.slice(0, 4);
}

/**
 * Convert shape to points format for rendering
 */
function shapeToPoints(shape, offsetX, offsetY) {
  switch (shape.type) {
    case 'circle':
      // Return center and radius point
      return [
        { x: shape.center.x + offsetX, y: shape.center.y + offsetY },
        { x: shape.center.x + shape.radius + offsetX, y: shape.center.y + offsetY }
      ];

    case 'rectangle':
      // Return the 4 corners
      return shape.corners.map(corner => ({
        x: corner.x + offsetX,
        y: corner.y + offsetY
      }));

    case 'polygon':
    default:
      // Return contour points
      return shape.points.map(point => ({
        x: point.x + offsetX,
        y: point.y + offsetY
      }));
  }
}

/**
 * Main function to detect shape in clicked region
 */
export function detectShapeAtPoint(imageData, clickPoint, regionSize = 100, minPoints = 4) {
  const { x, y } = clickPoint;
  const width = imageData.width;
  const height = imageData.height;

  // Ensure click point is within bounds
  const centerX = Math.max(regionSize/2, Math.min(width - regionSize/2, x));
  const centerY = Math.max(regionSize/2, Math.min(height - regionSize/2, y));

  console.log(`🎯 Detecting shape at (${centerX}, ${centerY})`);

  // 1. Crop region around click point
  const cropped = cropImageData(imageData, centerX, centerY, regionSize);
  console.log(`✂️ Cropped region: ${cropped.width}x${cropped.height}`);

  // 2. Convert to grayscale
  const gray = convertToGrayscale(cropped);
  console.log('🎨 Converted to grayscale');

  // 3. Apply edge detection
  const edges = detectEdges(gray);
  console.log('⚡ Applied edge detection');

  // 4. Find contours
  const contours = findContours(edges);
  console.log(`🔍 Found ${contours.length} contours`);

  if (contours.length === 0) {
    console.log('❌ No contours found');
    return {
      type: 'polygon',
      confidence: 0.1,
      points: [
        { x: centerX - 20, y: centerY - 20 },
        { x: centerX + 20, y: centerY - 20 },
        { x: centerX + 20, y: centerY + 20 },
        { x: centerX - 20, y: centerY + 20 }
      ]
    };
  }

  // 5. Classify the largest contour
  const largestContour = contours.reduce((max, curr) =>
    curr.length > max.length ? curr : max
  );

  const shape = classifyShape(largestContour);
  console.log(`📐 Classified as: ${shape?.type} (confidence: ${shape?.confidence})`);

  if (!shape) {
    // Fallback
    return {
      type: 'polygon',
      confidence: 0.1,
      points: [
        { x: centerX - 20, y: centerY - 20 },
        { x: centerX + 20, y: centerY - 20 },
        { x: centerX + 20, y: centerY + 20 },
        { x: centerX - 20, y: centerY + 20 }
      ]
    };
  }

  // 6. Convert to points format
  const points = shapeToPoints(shape, cropped.offsetX, cropped.offsetY);

  return {
    type: shape.type === 'circle' ? 'circle' : 'polygon',
    confidence: shape.confidence,
    points: points
  };
}

/**
 * Interpolate points to reach a minimum number
 */
function interpolatePoints(points, minPoints) {
  if (points.length >= minPoints) return points;
  
  const result = [...points];
  const segmentsNeeded = minPoints - points.length;
  
  // Add points by interpolating between existing points
  for (let i = 0; i < segmentsNeeded; i++) {
    const segmentIndex = i % (points.length - 1);
    const p1 = points[segmentIndex];
    const p2 = points[segmentIndex + 1];
    
    // Add point at 50% between p1 and p2
    const newPoint = {
      x: Math.round((p1.x + p2.x) / 2),
      y: Math.round((p1.y + p2.y) / 2)
    };
    
    result.splice(segmentIndex + 1, 0, newPoint);
  }
  
  return result.slice(0, minPoints); // Ensure we don't exceed minPoints
}

/**
 * Get enhanced points for circle (center + radius point)
 */
export function getCirclePoints(contourPoints) {
  if (contourPoints.length < 4) return [];

  const cx = contourPoints.reduce((sum, p) => sum + p.x, 0) / contourPoints.length;
  const cy = contourPoints.reduce((sum, p) => sum + p.y, 0) / contourPoints.length;
  const radius = Math.hypot(contourPoints[0].x - cx, contourPoints[0].y - cy);

  return [
    { x: Math.round(cx), y: Math.round(cy) },
    { x: Math.round(cx + radius), y: Math.round(cy) },
  ];
}
