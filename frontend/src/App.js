import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import AdminPage from './pages/AdminPage';
import JudgeScoring from './components/judge/JudgeScoring';
import ProjectorView from './components/public/ProjectorView';
import './App.css';

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/" element={<Navigate to="/admin" replace />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/judge" element={<JudgeScoring />} />
          <Route path="/projector" element={<ProjectorView />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
