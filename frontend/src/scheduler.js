/**
 * Core Scheduler and Validator Engine for Frontend
 */

export function validateData(tasks, rates) {
  const errors = [];

  if (!Array.isArray(tasks) || tasks.length === 0) {
    errors.push("Task list is empty or invalid.");
    return { isValid: false, errors };
  }

  if (!Array.isArray(rates) || rates.length === 0) {
    errors.push("Rate table is empty or invalid.");
    return { isValid: false, errors };
  }

  // Map rates for quick lookup
  const rateMap = new Map();
  rates.forEach((r, index) => {
    if (!r.rate_name || r.rate_name.trim() === "") {
      errors.push(`Row ${index + 1} in Rate table has an empty rate name.`);
      return;
    }
    const name = r.rate_name.trim();
    if (rateMap.has(name)) {
      errors.push(`Duplicate rate name in Rate table: "${name}".`);
    }
    const priceVal = parseFloat(r.price);
    if (isNaN(priceVal) || priceVal < 0) {
      errors.push(`Rate "${name}" has an invalid price: "${r.price}". Price must be a non-negative number.`);
    }
    rateMap.set(name, priceVal);
  });

  // Track task IDs to check duplicates
  const taskIds = new Set();
  const taskMap = new Map();

  tasks.forEach((t, index) => {
    const rowNum = index + 1;
    if (!t.id || t.id.trim() === "") {
      errors.push(`Row ${rowNum} in Task list has an empty Task ID.`);
      return;
    }
    const id = t.id.trim();
    if (taskIds.has(id)) {
      errors.push(`Duplicate Task ID in Task list: "${id}" at row ${rowNum}.`);
    }
    taskIds.add(id);
    taskMap.set(id, t);

    // Validate rate name reference
    if (!t.rate_name || t.rate_name.trim() === "") {
      errors.push(`Task "${id}" (row ${rowNum}) is missing a rate name.`);
    } else {
      const rName = t.rate_name.trim();
      if (!rateMap.has(rName)) {
        errors.push(`Task "${id}" references a rate name "${rName}" that does not exist in the rate table.`);
      }
    }

    // Validate quantity
    const qty = parseFloat(t.quantity);
    if (isNaN(qty) || qty < 0) {
      errors.push(`Task "${id}" has an invalid quantity: "${t.quantity}". Must be a non-negative number.`);
    }

    // Validate duration
    const dur = parseFloat(t.duration);
    if (isNaN(dur) || dur < 0) {
      errors.push(`Task "${id}" has an invalid duration: "${t.duration}". Must be a non-negative number.`);
    }
  });

  // Check dependencies exist
  tasks.forEach((t) => {
    if (!t.id || t.id.trim() === "") return;
    const id = t.id.trim();

    if (t.dependencies && t.dependencies.toString().trim() !== "") {
      const deps = typeof t.dependencies === 'string' 
        ? t.dependencies.split(/[,;]/).map(d => d.trim()).filter(Boolean)
        : Array.isArray(t.dependencies) ? t.dependencies : [t.dependencies];
      
      deps.forEach(depId => {
        if (!taskIds.has(depId)) {
          errors.push(`Task "${id}" depends on task "${depId}", which does not exist.`);
        }
      });
    }
  });

  // If there are structural errors, don't check for cycles yet
  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  // Cycle detection
  const inDegree = {};
  const adjList = {};

  tasks.forEach(t => {
    const id = t.id.trim();
    inDegree[id] = 0;
    adjList[id] = [];
  });

  tasks.forEach(t => {
    const id = t.id.trim();
    if (t.dependencies && t.dependencies.toString().trim() !== "") {
      const deps = typeof t.dependencies === 'string'
        ? t.dependencies.split(/[,;]/).map(d => d.trim()).filter(Boolean)
        : Array.isArray(t.dependencies) ? t.dependencies : [t.dependencies];
      const uniqueDeps = [...new Set(deps)];
      uniqueDeps.forEach(depId => {
        if (adjList[depId]) {
          adjList[depId].push(id);
          inDegree[id]++;
        }
      });
    }
  });

  const queue = [];
  Object.keys(inDegree).forEach(id => {
    if (inDegree[id] === 0) {
      queue.push(id);
    }
  });

  let processedCount = 0;
  while (queue.length > 0) {
    const curr = queue.shift();
    processedCount++;
    (adjList[curr] || []).forEach(neighbor => {
      inDegree[neighbor]--;
      if (inDegree[neighbor] === 0) {
        queue.push(neighbor);
      }
    });
  }

  if (processedCount < tasks.length) {
    const visited = {};
    const path = [];
    let cycleFound = false;
    let cycleStr = "";

    const dfs = (node) => {
      if (cycleFound) return;
      visited[node] = 1;
      path.push(node);

      const neighbors = adjList[node] || [];
      for (const nextNode of neighbors) {
        if (visited[nextNode] === 1) {
          cycleFound = true;
          const cycleStartIndex = path.indexOf(nextNode);
          const cyclePath = path.slice(cycleStartIndex);
          cycleStr = `Circular dependency detected: ${cyclePath.join(" -> ")} -> ${nextNode}`;
          return;
        } else if (!visited[nextNode]) {
          dfs(nextNode);
        }
      }
      path.pop();
      visited[node] = 2;
    };

    for (const task of tasks) {
      const id = task.id.trim();
      if (!visited[id]) {
        dfs(id);
      }
    }

    errors.push(cycleStr || "Circular dependencies detected in task scheduling.");
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

export function calculateSchedule(tasks, rates) {
  const rateMap = new Map();
  rates.forEach(r => {
    rateMap.set(r.rate_name.trim(), parseFloat(r.price));
  });

  const taskMap = new Map();
  const scheduledTasks = tasks.map(t => {
    const id = t.id.trim();
    const duration = parseFloat(t.duration) || 0;
    const quantity = parseFloat(t.quantity) || 0;
    const rateName = t.rate_name.trim();
    const ratePrice = rateMap.get(rateName) || 0;
    const cost = quantity * ratePrice;

    const taskCopy = {
      id,
      description: t.description || "",
      rate_name: rateName,
      quantity,
      duration,
      dependencies: t.dependencies 
        ? (typeof t.dependencies === 'string'
            ? t.dependencies.split(/[,;]/).map(d => d.trim()).filter(Boolean)
            : Array.isArray(t.dependencies) ? t.dependencies : [t.dependencies.toString()])
        : [],
      rate_price: ratePrice,
      cost,
      early_start: 0,
      early_end: 0
    };

    taskMap.set(id, taskCopy);
    return taskCopy;
  });

  const inDegree = {};
  const adjList = {};

  scheduledTasks.forEach(t => {
    inDegree[t.id] = 0;
    adjList[t.id] = [];
  });

  scheduledTasks.forEach(t => {
    t.dependencies.forEach(depId => {
      if (adjList[depId]) {
        adjList[depId].push(t.id);
        inDegree[t.id]++;
      }
    });
  });

  const queue = [];
  scheduledTasks.forEach(t => {
    if (inDegree[t.id] === 0) {
      queue.push(t.id);
    }
  });

  while (queue.length > 0) {
    const currId = queue.shift();
    const currTask = taskMap.get(currId);

    let maxDependencyEnd = 0;
    currTask.dependencies.forEach(depId => {
      const depTask = taskMap.get(depId);
      if (depTask && depTask.early_end > maxDependencyEnd) {
        maxDependencyEnd = depTask.early_end;
      }
    });

    currTask.early_start = maxDependencyEnd;
    currTask.early_end = currTask.early_start + currTask.duration;

    (adjList[currId] || []).forEach(neighborId => {
      inDegree[neighborId]--;
      if (inDegree[neighborId] === 0) {
        queue.push(neighborId);
      }
    });
  }

  let totalCost = 0;
  let maxEndDay = 0;

  scheduledTasks.forEach(t => {
    totalCost += t.cost;
    if (t.early_end > maxEndDay) {
      maxEndDay = t.early_end;
    }
  });

  return {
    scheduledTasks,
    summary: {
      total_cost: totalCost,
      total_duration: maxEndDay,
      task_count: scheduledTasks.length,
      rate_count: rates.length
    }
  };
}
