import React from 'react';

function NotesPanel({ notes, setNotes }) {
  return (
    <div className="panel card">
      <div className="panel-header">Notes</div>
      <textarea
        className="notes-textarea"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Triangle building marked for event area..."
      />
    </div>
  );
}

export default NotesPanel;
