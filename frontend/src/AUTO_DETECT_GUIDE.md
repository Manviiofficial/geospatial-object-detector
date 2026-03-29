# Auto Shape Detection Feature Guide

## Overview
The Auto Shape Detection feature allows you to automatically detect and create shapes (triangles, polygons, circles) by simply clicking on a region in the image. The system will analyze the clicked area and automatically extract the shape boundaries.

## How to Use

### Step 1: Upload an Image
- Click **"Upload Image"** button
- Select an image from your computer

### Step 2: Enable Auto-Detect Mode
- Click the **"Auto-Detect Shape"** button in the toolbar
- The button will highlight to show it's active

### Step 3: Click on a Shape
- Click on any region/building/object in the image that you want to detect
- The system will:
  - Analyze the clicked region
  - Detect edges and contours
  - Classify the shape type (triangle, circle, or polygon)
  - Automatically create the object if confidence is sufficient
  - Save it to the database

## What Gets Detected

### Shapes Detected:
- **Circles**: Regions with circular/round boundaries
- **Triangles**: Regions with 3 distinct corners (3-sided polygons)
- **Polygons**: Any other closed shape with 4+ sides

### Detection Quality:
- **High Confidence (>0.7)**: The system will save the shape automatically
- **Medium Confidence (0.3-0.7)**: Shape is detected but with lower accuracy
- **Low Confidence (<0.3)**: Detection skipped, try clicking on a clearer region

## Technical Details

### How It Works:
1. **Input Processing**: Extracts a region around the clicked point
2. **Edge Detection**: Uses Sobel operator to find image edges
3. **Gaussian Blur**: Reduces noise for better edge detection
4. **Contour Finding**: Traces the boundaries of detected objects
5. **Contour Simplification**: Reduces noise points using Douglas-Peucker algorithm
6. **Shape Classification**: Determines if the shape is a circle, triangle, or polygon
7. **Database Storage**: Saves detected shape with points and metadata

### Parameters You Can Adjust:
In `frontend/src/utils/shapeDetection.js`:

```javascript
// Region size to analyze (larger = more area checked, slower)
const regionSize = 150;

// Gaussian blur radius (larger = more noise reduction)
const blurRadius = 2;

// Contour simplification tolerance (larger = fewer points)
const tolerance = 3;

// Edge detection threshold (higher = only strong edges)
const threshold = 100;
```

## Tips for Best Results

1. **Clear Boundaries**: Shapes with distinct edges are detected better
2. **Good Contrast**: High contrast between shape and background improves detection
3. **Click in Center**: Click near the center of the shape you want to detect
4. **Suitable Sizes**: Shapes should be at least 50x50 pixels for reliable detection
5. **Zoom Level**: Use appropriate zoom for better detection accuracy

## Troubleshooting

### "Low Confidence" Messages
- **Problem**: Detection is too uncertain
- **Solution**: 
  - Try clicking on a more distinct shape
  - Look for shapes with clearer boundaries
  - Use a clearer/higher contrast image

### Shape Not Detected
- **Problem**: System didn't recognize any shape
- **Solution**:
  - Click directly on a closed shape
  - Make sure the region has closed boundaries
  - Check image contrast and brightness

### Incorrect Shape Type
- **Problem**: Circle detected as polygon or vice versa
- **Solution**:
  - Click more precisely on the shape center
  - Ensure the shape is more clearly defined
  - Try manual drawing mode for precise control

## Comparing with Manual Drawing

| Aspect | Auto-Detect | Manual Drawing |
|--------|-------------|----------------|
| Speed | Very Fast | Slower (click multiple points) |
| Accuracy | Good for clear shapes | Perfect control |
| Best For | Buildings, clear objects | Complex or ambiguous shapes |
| Learning Curve | Easy (just click) | Requires practice |
| Flexibility | Automatic boundaries | Full control over points |

## Database Storage

Auto-detected shapes are stored with:
- `name`: "Circle (Auto-Detected)", "Triangle (Auto-Detected)", etc.
- `type`: 'circle', 'triangle', or 'polygon'
- `points`: Array of detected boundary points
- `location`: Bounding box coordinates
- `movable`: Based on lock setting (0=movable, 1=locked)

This makes auto-detected shapes indistinguishable from manually drawn ones once stored.
