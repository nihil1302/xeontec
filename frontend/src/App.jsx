import React, { useState, useEffect, useRef } from 'react';
import { 
  Upload, 
  Download, 
  FileText, 
  DollarSign, 
  Clock, 
  Layers, 
  AlertTriangle, 
  Plus, 
  Trash2, 
  X, 
  Settings, 
  RefreshCw,
  Info
} from 'lucide-react';
import { validateData, calculateSchedule } from './scheduler';

const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:5050'
  : window.location.origin;

function App() {
  // Application State
  const [tasks, setTasks] = useState([]);
  const [rates, setRates] = useState([]);
  const [summary, setSummary] = useState({ total_cost: 0, total_duration: 0, task_count: 0, rate_count: 0 });
  const [errors, setErrors] = useState([]);
  const [isUploaded, setIsUploaded] = useState(false);
  const [loading, setLoading] = useState(false);
  
  // File inputs
  const [tasksFile, setTasksFile] = useState(null);
  const [ratesFile, setRatesFile] = useState(null);
  
  // Inline editing state
  const [editingCell, setEditingCell] = useState(null); // { taskId, field }
  const [editValue, setEditValue] = useState('');
  
  // Drawer state
  const [isRateDrawerOpen, setIsRateDrawerOpen] = useState(false);
  const [newRateName, setNewRateName] = useState('');
  const [newRatePrice, setNewRatePrice] = useState('');

  // Date selection state
  const [useCalendarDates, setUseCalendarDates] = useState(false);
  const [projectStartDate, setProjectStartDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });

  // Automatically trigger schedule updates on data changes if already uploaded
  const handleDataChange = (updatedTasks, updatedRates) => {
    const validation = validateData(updatedTasks, updatedRates);
    if (!validation.isValid) {
      setErrors(validation.errors);
      // We still update the state so the user can fix the typos/errors in the UI
      setTasks(updatedTasks);
      setRates(updatedRates);
    } else {
      setErrors([]);
      const result = calculateSchedule(updatedTasks, updatedRates);
      setTasks(result.scheduledTasks);
      setRates(updatedRates);
      setSummary(result.summary);
    }
  };

  // Upload spreadsheets to backend API
  const handleUpload = async (e) => {
    e.preventDefault();
    if (!tasksFile || !ratesFile) {
      setErrors(['Please select both a Task List and a Rate Table spreadsheet.']);
      return;
    }

    setLoading(true);
    setErrors([]);

    const formData = new FormData();
    formData.append('tasks', tasksFile);
    formData.append('rates', ratesFile);

    try {
      const response = await fetch(`${BACKEND_URL}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        setErrors(data.errors || ['An error occurred while uploading spreadsheets.']);
      } else {
        setTasks(data.tasks);
        setRates(data.rates);
        setSummary(data.summary);
        setIsUploaded(true);
      }
    } catch (err) {
      console.error(err);
      setErrors([`Could not connect to the backend server. Make sure it is running at ${BACKEND_URL}`]);
    } finally {
      setLoading(false);
    }
  };

  // Export updated spreadsheet from backend
  const handleExport = async () => {
    if (errors.length > 0) {
      alert("Cannot export until all validation errors are resolved.");
      return;
    }

    try {
      setLoading(true);
      const response = await fetch(`${BACKEND_URL}/api/export`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tasks, rates }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.errors?.join(', ') || 'Export failed');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'project_schedule_updated.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert(`Export failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Cell Edit Actions
  const startEditing = (taskId, field, currentValue) => {
    setEditingCell({ taskId, field });
    setEditValue(currentValue.toString());
  };

  const saveCellEdit = (taskId, field) => {
    if (!editingCell) return;

    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        let val = editValue;
        
        // Convert to numbers for numeric columns
        if (field === 'duration' || field === 'quantity') {
          const parsed = parseFloat(val);
          val = isNaN(parsed) ? 0 : parsed;
        }

        return {
          ...t,
          [field]: val
        };
      }
      return t;
    });

    handleDataChange(updatedTasks, rates);
    setEditingCell(null);
  };

  const handleKeyDown = (e, taskId, field) => {
    if (e.key === 'Enter') {
      saveCellEdit(taskId, field);
    } else if (e.key === 'Escape') {
      setEditingCell(null);
    }
  };

  // Rate Drawer Actions
  const updateRatePrice = (rateName, newPrice) => {
    const priceVal = parseFloat(newPrice);
    const updatedRates = rates.map(r => {
      if (r.rate_name === rateName) {
        return { ...r, price: isNaN(priceVal) ? 0 : priceVal };
      }
      return r;
    });
    handleDataChange(tasks, updatedRates);
  };

  const addNewRate = (e) => {
    e.preventDefault();
    if (!newRateName.trim()) return;
    const priceVal = parseFloat(newRatePrice);
    
    const rateExists = rates.some(r => r.rate_name.trim().toLowerCase() === newRateName.trim().toLowerCase());
    if (rateExists) {
      alert("Rate already exists.");
      return;
    }

    const updatedRates = [
      ...rates,
      { rate_name: newRateName.trim(), price: isNaN(priceVal) ? 0 : priceVal }
    ];
    handleDataChange(tasks, updatedRates);
    setNewRateName('');
    setNewRatePrice('');
  };

  const deleteRate = (rateName) => {
    const updatedRates = rates.filter(r => r.rate_name !== rateName);
    handleDataChange(tasks, updatedRates);
  };

  // Helper: Format calendar dates based on relative days
  const getCalendarDate = (dayOffset) => {
    if (!useCalendarDates || !projectStartDate) return `Day ${dayOffset}`;
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayOffset);
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  const getFullCalendarDate = (dayOffset) => {
    if (!projectStartDate) return `Day ${dayOffset}`;
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayOffset);
    return date.toISOString().split('T')[0];
  };

  // SVG Gantt rendering calculations
  const renderGanttChart = () => {
    if (tasks.length === 0 || errors.length > 0) {
      return (
        <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
          Upload data and resolve any errors to display the Gantt chart.
        </div>
      );
    }

    const rowHeight = 45;
    const headerHeight = 40;
    const dayWidth = 40; // width in pixels per project day
    const leftPadding = 180; // width of task label column
    
    const maxDuration = Math.max(10, summary.total_duration);
    const chartWidth = leftPadding + (maxDuration * dayWidth) + 40;
    const chartHeight = headerHeight + (tasks.length * rowHeight) + 20;

    // Create days array for timeline grid
    const days = [];
    for (let i = 0; i <= maxDuration; i++) {
      days.push(i);
    }

    return (
      <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="gantt-svg">
        <defs>
          <linearGradient id="gantt-gradient-indigo" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
          <linearGradient id="gantt-gradient-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(14, 165, 233, 0.5)" />
          </marker>
        </defs>

        {/* Timeline Header Row */}
        <g>
          <rect width={chartWidth} height={headerHeight} fill="rgba(17, 24, 39, 0.4)" />
          <text x={10} y={headerHeight / 2} fill="var(--text-secondary)" fontSize="11" fontWeight="700" dominantBaseline="middle">TASKS</text>
          
          {/* Day Ticks */}
          {days.map((day) => {
            const x = leftPadding + (day * dayWidth);
            return (
              <g key={day}>
                <text x={x} y={headerHeight / 2} className="gantt-tick-text" textAnchor="middle">
                  {getCalendarDate(day)}
                </text>
              </g>
            );
          })}
        </g>

        {/* Vertical Grid Lines */}
        {days.map((day) => {
          const x = leftPadding + (day * dayWidth);
          const isMajor = day % 5 === 0 || day === 0;
          return (
            <line 
              key={day}
              x1={x} 
              y1={headerHeight} 
              x2={x} 
              y2={chartHeight} 
              className={isMajor ? "gantt-grid-line-bold" : "gantt-grid-line"} 
            />
          );
        })}

        {/* Task Rows & Bars */}
        {tasks.map((task, index) => {
          const y = headerHeight + (index * rowHeight);
          const barX = leftPadding + (task.early_start * dayWidth);
          const barWidth = task.duration * dayWidth;
          
          return (
            <g key={task.id}>
              {/* Row background highlight */}
              <rect x="0" y={y} width={chartWidth} height={rowHeight} className="gantt-task-row-bg" />
              
              {/* Task Label */}
              <text x="10" y={y + (rowHeight / 2)} className="gantt-task-label">
                {task.id} - {task.description.length > 20 ? task.description.slice(0, 18) + '...' : task.description}
              </text>

              {/* Task Duration Background Track */}
              <rect x={leftPadding} y={y + 12} width={maxDuration * dayWidth} height={20} className="gantt-bar-bg" />

              {/* Task Gantt Bar */}
              {task.duration > 0 && (
                <rect 
                  x={barX} 
                  y={y + 12} 
                  width={barWidth} 
                  height={20} 
                  className="gantt-bar"
                  title={`${task.description}: ${task.duration} days`}
                />
              )}
              
              {/* Gantt Bar text (duration indicator) */}
              {task.duration > 0 && barWidth > 35 && (
                <text x={barX + (barWidth / 2)} y={y + 22} className="gantt-bar-text">
                  {task.duration}d
                </text>
              )}
            </g>
          );
        })}

        {/* Dependency lines drawn over the bars */}
        {tasks.map((task, index) => {
          const y = headerHeight + (index * rowHeight) + 22; // Mid y of task bar
          const barX = leftPadding + (task.early_start * dayWidth);

          return (task.dependencies || []).map((depId) => {
            const depIndex = tasks.findIndex(t => t.id === depId);
            if (depIndex === -1) return null;

            const depTask = tasks[depIndex];
            const depY = headerHeight + (depIndex * rowHeight) + 22; // Mid y of dependency bar
            const depEndX = leftPadding + (depTask.early_end * dayWidth);

            // Draw a beautiful orthogonal line from dependency end to task start
            // S-curve connector path
            const midX = depEndX + 10;
            const pathData = `M ${depEndX} ${depY} L ${midX} ${depY} L ${midX} ${y} L ${barX} ${y}`;

            return (
              <path
                key={`${depId}-${task.id}`}
                d={pathData}
                className="gantt-dep-line"
                markerEnd="url(#arrow)"
                title={`${depId} ➔ ${task.id}`}
              />
            );
          });
        })}
      </svg>
    );
  };

  return (
    <div className="app-container fade-in">
      {/* Header */}
      <header className="app-header">
        <div className="app-title-group">
          <h1>
            <Layers className="text-indigo-400" />
            Project Gantt & Cost Engine
          </h1>
          <p>Spreadsheet-driven critical path scheduler and instant budget calculator</p>
        </div>
        
        {isUploaded && (
          <div className="panel-actions">
            <button className="btn btn-secondary" onClick={() => setIsRateDrawerOpen(true)}>
              <Settings size={16} /> Manage Rates
            </button>
            <button className="btn btn-primary" onClick={handleExport} disabled={loading || errors.length > 0}>
              <Download size={16} /> Export to Excel
            </button>
          </div>
        )}
      </header>

      {/* Structured Error Banner */}
      {errors.length > 0 && (
        <div className="error-panel">
          <div className="error-header">
            <AlertTriangle />
            <span>Data Validation Failed</span>
          </div>
          <ul className="error-list">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '12px', paddingLeft: '28px' }}>
            Please correct the spreadsheet file and re-upload, or fix the values directly using the table below.
          </p>
        </div>
      )}

      {/* Step 1: Uploading Area */}
      {!isUploaded && (
        <div className="glass-panel">
          <div className="panel-header">
            <h2>Initialize Project Schedule</h2>
          </div>
          
          <form onSubmit={handleUpload} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="upload-grid">
              
              {/* Task list upload card */}
              <div 
                className={`upload-card ${tasksFile ? 'active' : ''}`}
                onClick={() => document.getElementById('tasks-input').click()}
              >
                <input 
                  type="file" 
                  id="tasks-input" 
                  accept=".csv,.xlsx,.xls" 
                  style={{ display: 'none' }} 
                  onChange={(e) => setTasksFile(e.target.files[0])} 
                />
                <FileText className="upload-icon" />
                <h3>1. Upload Task List</h3>
                <p>Excel or CSV format</p>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Must contain: id, description, rate_name, quantity, duration, dependencies
                </span>
                {tasksFile && (
                  <div style={{ marginTop: '16px' }}>
                    <span className="file-badge">{tasksFile.name}</span>
                  </div>
                )}
              </div>

              {/* Rate table upload card */}
              <div 
                className={`upload-card ${ratesFile ? 'active' : ''}`}
                onClick={() => document.getElementById('rates-input').click()}
              >
                <input 
                  type="file" 
                  id="rates-input" 
                  accept=".csv,.xlsx,.xls" 
                  style={{ display: 'none' }} 
                  onChange={(e) => setRatesFile(e.target.files[0])} 
                />
                <DollarSign className="upload-icon" />
                <h3>2. Upload Rate Table</h3>
                <p>Excel or CSV format</p>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Must contain: rate_name, price
                </span>
                {ratesFile && (
                  <div style={{ marginTop: '16px' }}>
                    <span className="file-badge">{ratesFile.name}</span>
                  </div>
                )}
              </div>

            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button 
                type="submit" 
                className="btn btn-primary" 
                style={{ padding: '12px 36px', fontSize: '1rem' }}
                disabled={loading || !tasksFile || !ratesFile}
              >
                {loading ? <RefreshCw className="animate-spin" /> : <Upload />}
                Analyze spreadsheets & build schedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dashboard & Workspace */}
      {isUploaded && (
        <>
          {/* KPI Dashboard */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-icon-wrapper">
                <DollarSign />
              </div>
              <div className="kpi-info">
                <h4>Total Project Cost</h4>
                <p>₹{summary.total_cost.toLocaleString('en-IN')}</p>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-icon-wrapper cyan">
                <Clock />
              </div>
              <div className="kpi-info">
                <h4>Project Duration</h4>
                <p>{summary.total_duration} Days</p>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-icon-wrapper teal">
                <Layers />
              </div>
              <div className="kpi-info">
                <h4>Scheduled Tasks</h4>
                <p>{summary.task_count}</p>
              </div>
            </div>
            
            {/* Calendar Start Date Controls */}
            <div className="kpi-card" style={{ flexGrow: 1.5, minWidth: '280px' }}>
              <div className="kpi-info" style={{ width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4>Project Start Date</h4>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', cursor: 'pointer', color: 'var(--color-primary)' }}>
                    <input 
                      type="checkbox" 
                      checked={useCalendarDates} 
                      onChange={(e) => setUseCalendarDates(e.target.checked)} 
                    />
                    Enable Calendar Dates
                  </label>
                </div>
                <input 
                  type="date" 
                  className="form-input" 
                  style={{ width: '100%', marginTop: '6px', padding: '4px 8px' }}
                  value={projectStartDate}
                  onChange={(e) => setProjectStartDate(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Main workspace */}
          <div className="dashboard-workspace">
            
            {/* Left: Task spreadsheet view */}
            <div className="glass-panel" style={{ overflow: 'hidden' }}>
              <div className="panel-header">
                <h2>
                  <FileText /> Live Spreadsheet Editor
                </h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Double-click fields to edit duration, quantities, rates, and predecessors.
                </span>
              </div>
              
              <div className="table-container">
                <table className="spreadsheet-table">
                  <thead>
                    <tr>
                      <th style={{ width: '60px' }}>ID</th>
                      <th>Description</th>
                      <th style={{ width: '100px' }}>Qty</th>
                      <th style={{ width: '120px' }}>Rate</th>
                      <th style={{ width: '100px' }}>Unit (₹)</th>
                      <th style={{ width: '110px' }}>Cost (₹)</th>
                      <th style={{ width: '90px' }}>Days</th>
                      <th>Predecessors</th>
                      <th style={{ width: '150px' }}>Timeline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map(t => (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 'bold', color: 'var(--color-primary)' }}>{t.id}</td>
                        <td style={{ color: 'var(--text-primary)' }}>{t.description}</td>
                        
                        {/* Quantity cell edit */}
                        <td>
                          {editingCell && editingCell.taskId === t.id && editingCell.field === 'quantity' ? (
                            <input 
                              type="number"
                              className="cell-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => saveCellEdit(t.id, 'quantity')}
                              onKeyDown={(e) => handleKeyDown(e, t.id, 'quantity')}
                              autoFocus
                            />
                          ) : (
                            <div 
                              className="editable-cell" 
                              onDoubleClick={() => startEditing(t.id, 'quantity', t.quantity)}
                            >
                              {t.quantity}
                            </div>
                          )}
                        </td>

                        {/* Rate name selector */}
                        <td>
                          {editingCell && editingCell.taskId === t.id && editingCell.field === 'rate_name' ? (
                            <select 
                              className="cell-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => saveCellEdit(t.id, 'rate_name')}
                              onKeyDown={(e) => handleKeyDown(e, t.id, 'rate_name')}
                              autoFocus
                            >
                              {rates.map(r => (
                                <option key={r.rate_name} value={r.rate_name}>{r.rate_name}</option>
                              ))}
                            </select>
                          ) : (
                            <div 
                              className="editable-cell" 
                              onDoubleClick={() => startEditing(t.id, 'rate_name', t.rate_name)}
                            >
                              {t.rate_name}
                            </div>
                          )}
                        </td>

                        {/* Cost rates (readonly lookup) */}
                        <td style={{ color: 'var(--text-secondary)' }}>₹{t.rate_price}</td>
                        
                        {/* Task cost (readonly calculation) */}
                        <td style={{ fontWeight: 500 }}>₹{t.cost.toLocaleString('en-IN')}</td>

                        {/* Duration cell edit */}
                        <td>
                          {editingCell && editingCell.taskId === t.id && editingCell.field === 'duration' ? (
                            <input 
                              type="number"
                              className="cell-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => saveCellEdit(t.id, 'duration')}
                              onKeyDown={(e) => handleKeyDown(e, t.id, 'duration')}
                              autoFocus
                            />
                          ) : (
                            <div 
                              className="editable-cell" 
                              style={{ fontWeight: 'bold', color: 'var(--color-secondary)' }}
                              onDoubleClick={() => startEditing(t.id, 'duration', t.duration)}
                            >
                              {t.duration}
                            </div>
                          )}
                        </td>

                        {/* Predecessors cell edit */}
                        <td>
                          {editingCell && editingCell.taskId === t.id && editingCell.field === 'dependencies' ? (
                            <input 
                              type="text"
                              className="cell-edit-input"
                              value={editValue}
                              placeholder="e.g. T1; T2"
                              onChange={(e) => setEditValue(e.target.value)}
                              onBlur={() => saveCellEdit(t.id, 'dependencies')}
                              onKeyDown={(e) => handleKeyDown(e, t.id, 'dependencies')}
                              autoFocus
                            />
                          ) : (
                            <div 
                              className="editable-cell" 
                              onDoubleClick={() => startEditing(t.id, 'dependencies', t.dependencies.join('; '))}
                            >
                              {t.dependencies.join('; ') || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                            </div>
                          )}
                        </td>

                        {/* Calculated start/end timeline display */}
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {useCalendarDates ? (
                            <div>
                              <div>S: {getFullCalendarDate(t.early_start)}</div>
                              <div>E: {getFullCalendarDate(t.early_end)}</div>
                            </div>
                          ) : (
                            <span>Day {t.early_start} ➔ Day {t.early_end}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Reset button to clear everything and start over */}
              <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-start' }}>
                <button 
                  className="btn btn-secondary" 
                  style={{ color: 'var(--color-danger)' }}
                  onClick={() => {
                    if (confirm("Reset current project schedule and upload new spreadsheets?")) {
                      setIsUploaded(false);
                      setTasks([]);
                      setRates([]);
                      setErrors([]);
                      setTasksFile(null);
                      setRatesFile(null);
                    }
                  }}
                >
                  <Trash2 size={14} /> Clear and Re-upload
                </button>
              </div>
            </div>

            {/* Right: Gantt Chart */}
            <div className="glass-panel gantt-chart-container">
              <div className="gantt-header">
                <h2>
                  <Clock /> Dynamic Gantt Timeline
                </h2>
                <div className="legend">
                  <div className="legend-item">
                    <span className="legend-dot" style={{ background: 'var(--color-primary)' }}></span>
                    <span>Task Bar</span>
                  </div>
                  <div className="legend-item">
                    <span className="legend-dot" style={{ border: '1px dashed var(--color-secondary)' }}></span>
                    <span>Predecessor link</span>
                  </div>
                </div>
              </div>

              <div className="gantt-scrollable">
                {renderGanttChart()}
              </div>
            </div>

          </div>
        </>
      )}

      {/* Rate Table Side Drawer */}
      {isRateDrawerOpen && (
        <>
          <div className="drawer-backdrop" onClick={() => setIsRateDrawerOpen(false)}></div>
          <div className="drawer">
            <div className="drawer-header">
              <h3>
                <Settings style={{ display: 'inline', marginRight: '8px' }} />
                Rate Table Manager
              </h3>
              <button className="btn btn-secondary" style={{ padding: '6px' }} onClick={() => setIsRateDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>
            
            <div className="drawer-body">
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Adjust prices below. Updating values here will instantly update costs for all tasks referencing them.
              </p>
              
              {/* Rate table editable rows */}
              {rates.map(r => (
                <div key={r.rate_name} className="rate-edit-row">
                  <div style={{ fontWeight: 'bold' }}>{r.rate_name}</div>
                  <div>
                    <input 
                      type="number"
                      className="form-input"
                      style={{ width: '100%', padding: '4px 8px' }}
                      value={r.price}
                      onChange={(e) => updateRatePrice(r.rate_name, e.target.value)}
                    />
                  </div>
                  <button 
                    className="btn btn-secondary" 
                    style={{ padding: '6px', color: 'var(--color-danger)' }} 
                    onClick={() => deleteRate(r.rate_name)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              {/* Add new rate form */}
              <form onSubmit={addNewRate} className="add-rate-form">
                <div style={{ fontWeight: '600', fontSize: '0.9rem' }}>Add New Rate Definition</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input 
                    type="text" 
                    placeholder="Rate Name" 
                    className="form-input"
                    style={{ flex: 1.5 }}
                    value={newRateName}
                    onChange={(e) => setNewRateName(e.target.value)}
                  />
                  <input 
                    type="number" 
                    placeholder="Price (₹)" 
                    className="form-input"
                    style={{ flex: 1 }}
                    value={newRatePrice}
                    onChange={(e) => setNewRatePrice(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" style={{ justifyContent: 'center' }}>
                  <Plus size={14} /> Add Rate Rule
                </button>
              </form>
            </div>

            <div className="drawer-footer">
              <button className="btn btn-primary" onClick={() => setIsRateDrawerOpen(false)}>
                Done Editing
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default App;
