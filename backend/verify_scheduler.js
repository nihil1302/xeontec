import { validateData, calculateSchedule } from './scheduler.js';

console.log("=== RUNNING SCHEDULER TESTS ===");

const sampleRates = [
  { rate_name: "Architect", price: "600" },
  { rate_name: "Engineer", price: "500" },
  { rate_name: "Worker", price: "250" }
];

// Test Case 1: Valid task list and rate table
const validTasks = [
  { id: "T1", description: "Architectural Design", rate_name: "Architect", quantity: "10", duration: "5", dependencies: "" },
  { id: "T2", description: "Structural Drafting", rate_name: "Engineer", quantity: "15", duration: "3", dependencies: "T1" },
  { id: "T3", description: "Site Preparation", rate_name: "Worker", quantity: "20", duration: "4", dependencies: "" },
  { id: "T4", description: "Foundation Pouring", rate_name: "Worker", quantity: "30", duration: "6", dependencies: "T3; T2" }
];

console.log("\nTest Case 1: Valid inputs");
const v1 = validateData(validTasks, sampleRates);
console.log("Validation isValid:", v1.isValid, "errors:", v1.errors);
if (v1.isValid) {
  const s1 = calculateSchedule(validTasks, sampleRates);
  console.log("Summary:", JSON.stringify(s1.summary));
  console.log("Scheduled tasks:");
  s1.scheduledTasks.forEach(t => {
    console.log(`- Task ${t.id}: Start=${t.early_start}, End=${t.early_end}, Cost=₹${t.cost} (depends on: [${t.dependencies.join(', ')}])`);
  });
  
  // Verify T4 schedule
  // T1 ends at 5
  // T2 depends on T1, ends at 8
  // T3 ends at 4
  // T4 depends on T3 and T2, so starts at max(4, 8) = 8, ends at 14.
  const t4 = s1.scheduledTasks.find(t => t.id === 'T4');
  if (t4 && t4.early_start === 8 && t4.early_end === 14 && t4.cost === 7500) {
    console.log("✅ Test Case 1 PASS!");
  } else {
    console.log("❌ Test Case 1 FAIL!");
  }
}

// Test Case 2: Duplicate Task IDs
const dupTasks = [
  { id: "T1", description: "A", rate_name: "Architect", quantity: "10", duration: "5", dependencies: "" },
  { id: "T1", description: "B", rate_name: "Engineer", quantity: "10", duration: "5", dependencies: "" }
];
console.log("\nTest Case 2: Duplicate Task IDs");
const v2 = validateData(dupTasks, sampleRates);
console.log("Validation isValid:", v2.isValid, "errors:", v2.errors);
if (!v2.isValid && v2.errors.some(e => e.includes("Duplicate Task ID"))) {
  console.log("✅ Test Case 2 PASS!");
} else {
  console.log("❌ Test Case 2 FAIL!");
}

// Test Case 3: Circular dependency
const circularTasks = [
  { id: "T1", description: "A", rate_name: "Architect", quantity: "1", duration: "1", dependencies: "T2" },
  { id: "T2", description: "B", rate_name: "Engineer", quantity: "1", duration: "1", dependencies: "T1" }
];
console.log("\nTest Case 3: Circular dependency");
const v3 = validateData(circularTasks, sampleRates);
console.log("Validation isValid:", v3.isValid, "errors:", v3.errors);
if (!v3.isValid && v3.errors.some(e => e.includes("Circular dependency detected"))) {
  console.log("✅ Test Case 3 PASS!");
} else {
  console.log("❌ Test Case 3 FAIL!");
}

// Test Case 4: Missing rate reference
const missingRateTasks = [
  { id: "T1", description: "A", rate_name: "NonExistentRate", quantity: "1", duration: "1", dependencies: "" }
];
console.log("\nTest Case 4: Missing rate reference");
const v4 = validateData(missingRateTasks, sampleRates);
console.log("Validation isValid:", v4.isValid, "errors:", v4.errors);
if (!v4.isValid && v4.errors.some(e => e.includes("references a rate name \"NonExistentRate\" that does not exist"))) {
  console.log("✅ Test Case 4 PASS!");
} else {
  console.log("❌ Test Case 4 FAIL!");
}
