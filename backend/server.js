import express from 'express';
import cors from 'cors';
import multer from 'multer';
import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { validateData, calculateSchedule } from './scheduler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 5050;

app.use(cors());
app.use(express.json());

// Set up multer memory storage for spreadsheet uploads
const upload = multer({ storage: multer.memoryStorage() });

/**
 * Normalizes task records to standard keys: id, description, rate_name, quantity, duration, dependencies.
 */
function normalizeTasks(rawTasks) {
  return rawTasks.map(row => {
    const normalized = {};
    Object.keys(row).forEach(key => {
      const cleanKey = key.trim().toLowerCase().replace(/[\s_-]/g, '');
      if (cleanKey === 'id' || cleanKey === 'taskid' || cleanKey === 'task') {
        normalized.id = row[key];
      } else if (cleanKey === 'description' || cleanKey === 'desc' || cleanKey === 'taskdescription') {
        normalized.description = row[key];
      } else if (cleanKey === 'ratename' || cleanKey === 'rate' || cleanKey === 'role' || cleanKey === 'ratekey') {
        normalized.rate_name = row[key];
      } else if (cleanKey === 'quantity' || cleanKey === 'qty' || cleanKey === 'hours' || cleanKey === 'units') {
        normalized.quantity = row[key];
      } else if (cleanKey === 'duration' || cleanKey === 'days' || cleanKey === 'durationdays' || cleanKey === 'duration(days)') {
        normalized.duration = row[key];
      } else if (cleanKey === 'dependencies' || cleanKey === 'predecessors' || cleanKey === 'dependson' || cleanKey === 'dependency') {
        normalized.dependencies = row[key];
      }
    });

    return {
      id: normalized.id !== undefined && normalized.id !== null ? normalized.id.toString().trim() : '',
      description: normalized.description !== undefined && normalized.description !== null ? normalized.description.toString().trim() : '',
      rate_name: normalized.rate_name !== undefined && normalized.rate_name !== null ? normalized.rate_name.toString().trim() : '',
      quantity: normalized.quantity !== undefined && normalized.quantity !== '' && !isNaN(parseFloat(normalized.quantity)) ? parseFloat(normalized.quantity) : 0,
      duration: normalized.duration !== undefined && normalized.duration !== '' && !isNaN(parseFloat(normalized.duration)) ? parseFloat(normalized.duration) : 0,
      dependencies: normalized.dependencies !== undefined && normalized.dependencies !== null ? normalized.dependencies.toString().trim() : ''
    };
  });
}

/**
 * Normalizes rate records to standard keys: rate_name, price.
 */
function normalizeRates(rawRates) {
  return rawRates.map(row => {
    const normalized = {};
    Object.keys(row).forEach(key => {
      const cleanKey = key.trim().toLowerCase().replace(/[\s_-]/g, '');
      if (cleanKey === 'ratename' || cleanKey === 'rate' || cleanKey === 'role' || cleanKey === 'key') {
        normalized.rate_name = row[key];
      } else if (cleanKey === 'price' || cleanKey === 'standardprice' || cleanKey === 'priceperunit' || cleanKey === 'rateprice' || cleanKey === 'costperunit') {
        normalized.price = row[key];
      }
    });

    return {
      rate_name: normalized.rate_name !== undefined && normalized.rate_name !== null ? normalized.rate_name.toString().trim() : '',
      price: normalized.price !== undefined && normalized.price !== '' && !isNaN(parseFloat(normalized.price)) ? parseFloat(normalized.price) : 0
    };
  });
}

// Upload & Process Spreadsheets
app.post('/api/upload', upload.fields([
  { name: 'tasks', maxCount: 1 },
  { name: 'rates', maxCount: 1 }
]), (req, res) => {
  try {
    const files = req.files;
    if (!files || !files.tasks || !files.rates) {
      return res.status(400).json({ success: false, errors: ['Both a task list file and a rate table file are required.'] });
    }

    // Parse Task List
    const tasksBuffer = files.tasks[0].buffer;
    const tasksWb = XLSX.read(tasksBuffer, { type: 'buffer' });
    const tasksSheet = tasksWb.Sheets[tasksWb.SheetNames[0]];
    const rawTasks = XLSX.utils.sheet_to_json(tasksSheet);

    // Parse Rate Table
    const ratesBuffer = files.rates[0].buffer;
    const ratesWb = XLSX.read(ratesBuffer, { type: 'buffer' });
    const ratesSheet = ratesWb.Sheets[ratesWb.SheetNames[0]];
    const rawRates = XLSX.utils.sheet_to_json(ratesSheet);

    // Normalize keys
    const tasks = normalizeTasks(rawTasks);
    const rates = normalizeRates(rawRates);

    // Validate
    const validation = validateData(tasks, rates);
    if (!validation.isValid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    // Calculate initial schedule
    const result = calculateSchedule(tasks, rates);

    return res.json({
      success: true,
      tasks: result.scheduledTasks,
      rates: rates,
      summary: result.summary
    });
  } catch (error) {
    console.error('Error processing upload:', error);
    return res.status(500).json({ success: false, errors: [`Server error during upload parsing: ${error.message}`] });
  }
});

// Calculate updated schedule without files (takes JSON payload)
app.post('/api/calculate', (req, res) => {
  const { tasks, rates } = req.body;
  if (!tasks || !rates) {
    return res.status(400).json({ success: false, errors: ['Tasks and rates data are required.'] });
  }

  const validation = validateData(tasks, rates);
  if (!validation.isValid) {
    return res.status(400).json({ success: false, errors: validation.errors });
  }

  const result = calculateSchedule(tasks, rates);
  return res.json({
    success: true,
    tasks: result.scheduledTasks,
    summary: result.summary
  });
});

// Export updated schedule back to Excel
app.post('/api/export', (req, res) => {
  try {
    const { tasks, rates } = req.body;
    if (!tasks || !rates) {
      return res.status(400).json({ success: false, errors: ['Tasks and rates data are required for export.'] });
    }

    // Validate to make sure we don't export inconsistent data
    const validation = validateData(tasks, rates);
    if (!validation.isValid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    // Recompute schedule to guarantee correctness
    const result = calculateSchedule(tasks, rates);

    // Format tasks for friendly Excel viewing
    const excelTasks = result.scheduledTasks.map(t => ({
      'Task ID': t.id,
      'Description': t.description,
      'Rate Name': t.rate_name,
      'Quantity': t.quantity,
      'Rate Price (₹)': t.rate_price,
      'Cost (₹)': t.cost,
      'Duration (Days)': t.duration,
      'Dependencies': t.dependencies.join('; '),
      'Start Day': t.early_start,
      'End Day': t.early_end
    }));

    // Format rates for Excel
    const excelRates = rates.map(r => ({
      'Rate Name': r.rate_name,
      'Price (₹)': r.price
    }));

    // Build the workbook
    const wb = XLSX.utils.book_new();
    
    const taskSheet = XLSX.utils.json_to_sheet(excelTasks);
    XLSX.utils.book_append_sheet(wb, taskSheet, 'Tasks & Schedule');

    const rateSheet = XLSX.utils.json_to_sheet(excelRates);
    XLSX.utils.book_append_sheet(wb, rateSheet, 'Rate Table');

    // Create Excel buffer
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="project_schedule.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return res.send(buf);
  } catch (error) {
    console.error('Error generating export:', error);
    return res.status(500).json({ success: false, errors: [`Server error during Excel generation: ${error.message}`] });
  }
});

// Serve static assets from frontend build
app.use(express.static(path.join(__dirname, '../frontend/dist')));

// Wildcard route to handle React routing, serving index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
});

app.listen(port, () => {
  console.log(`Scheduler API Server running on port ${port}`);
});
