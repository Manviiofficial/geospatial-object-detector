const express = require('express');
const router = express.Router();
const ObjectModel = require('../models/ObjectModel');

// Create object
router.post('/', (req, res) => {
  const data = req.body;
  ObjectModel.create(data, (err, result) => {
    if (err) res.status(500).json({ error: err });
    else res.status(201).json({ id: result.insertId });
  });
});

// Get all
router.get('/', (req, res) => {
  ObjectModel.getAll((err, results) => {
    if (err) res.status(500).json({ error: err });
    else res.json(results);
  });
});

// Get one
router.get('/:id', (req, res) => {
  ObjectModel.getById(req.params.id, (err, results) => {
    if (err) res.status(500).json({ error: err });
    else res.json(results[0]);
  });
});

// Update object
router.put('/:id', (req, res) => {
  ObjectModel.update(req.params.id, req.body, (err) => {
    if (err) res.status(500).json({ error: err });
    else res.json({ success: true });
  });
});

// Delete object
router.delete('/:id', (req, res) => {
  ObjectModel.delete(req.params.id, (err) => {
    if (err) res.status(500).json({ error: err });
    else res.json({ success: true });
  });
});

module.exports = router;
