import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import AdminPage from './pages/AdminPage';
import JudgeScoring from './components/judge/JudgeScoring';
import ProjectorView from './components/public/ProjectorView';
import ResultsPage from './components/public/ResultsPage';
import './App.css';

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/" element={<Navigate to="/admin" replace />} />
          <Route path="/admin/:section?" element={<AdminPage />} />
          <Route path="/judge" element={<JudgeScoring />} />
          <Route path="/projector" element={<ProjectorView />} />
          <Route path="/results" element={<ResultsPage />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
