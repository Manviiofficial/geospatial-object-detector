const db = require('../db');

const ObjectModel = {
  getAll: (callback) => {
    db.query('SELECT * FROM objects', callback);
  },

  getById: (id, callback) => {
    db.query('SELECT * FROM objects WHERE id = ?', [id], callback);
  },

  create: (objectData, callback) => {
    db.query('INSERT INTO objects SET ?', objectData, callback);
  },

  update: (id, objectData, callback) => {
    db.query('UPDATE objects SET ? WHERE id = ?', [objectData, id], callback);
  },

  delete: (id, callback) => {
    db.query('DELETE FROM objects WHERE id = ?', [id], callback);
  }
};

module.exports = ObjectModel;
