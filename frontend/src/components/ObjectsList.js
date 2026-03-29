import React from 'react';

function ObjectsList({ objects, selectedId, onSelect, onDelete }) {
  return (
    <div className="panel card">
      <div className="panel-header">Objects List</div>
      <ul className="objects-list">
        {objects.map((obj) => (
          <li
            key={obj.id}
            className={selectedId === obj.id ? 'selected' : ''}
            onClick={() => onSelect && onSelect(obj.id)}
          >
            <div>
              <span className="obj-name">{obj.name || `Object ${obj.id}`}</span>
              <span className={`obj-type obj-type-${obj.type || 'other'}`}>{obj.type}</span>
            </div>
            <div className="obj-actions">
              <button onClick={(e) => { e.stopPropagation(); onDelete(obj.id); }}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default ObjectsList;
