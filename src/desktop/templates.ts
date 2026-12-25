/**
 * Pure element builders for the template gallery. Kept free of React and
 * Excalidraw imports so they can be unit-tested in Node; TemplateGallery
 * normalizes the returned literals with restoreElements before insertion.
 */

/** Extra vertical room between frames so Excalidraw's frame-name labels
 *  (drawn above each frame's top edge) don't collide with neighbouring content. */
const FRAME_LABEL_GAP = 64;

/** Screen-space insets used when fitting a freshly applied template, keeping
 *  the top frame's name label clear of the viewport edge at fit zoom. */
export const TEMPLATE_CANVAS_OFFSETS = { top: 48, right: 32, bottom: 32, left: 32 };

function genId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createTextElement(
  x: number,
  y: number,
  text: string,
  fontSize = 20,
  fontFamily = 1,
  width = 300,
  color = "#1a1a1a",
  backgroundColor = "transparent"
) {
  const id = genId();
  return {
    id,
    angle: 0,
    type: "text",
    x,
    y,
    width,
    height: fontSize * 1.5,
    text,
    fontSize,
    fontFamily,
    textAlign: "left",
    verticalAlign: "top",
    baseline: fontSize * 1.125,
    strokeColor: color,
    backgroundColor,
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: Date.now(),
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
    isDeleted: false,
    containerId: null,
    originalText: text,
    autoResize: true,
    lineHeight: 1.25,
  };
}

function createFrameElement(
  x: number,
  y: number,
  width: number,
  height: number,
  name: string,
  backgroundColor = "transparent"
) {
  const id = genId();
  return {
    id,
    angle: 0,
    type: "frame",
    x,
    y,
    width,
    height,
    name,
    isDeleted: false,
    strokeColor: "#2563eb",
    backgroundColor,
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    roundness: null,
    seed: Date.now(),
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
  };
}

function createRectangleElement(
  x: number,
  y: number,
  width: number,
  height: number,
  color = "#2563eb",
  backgroundColor = "rgba(37, 99, 235, 0.1)"
) {
  const id = genId();
  return {
    id,
    angle: 0,
    type: "rectangle",
    x,
    y,
    width,
    height,
    strokeColor: color,
    backgroundColor,
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    roundness: { type: 3 },
    seed: Date.now(),
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
    isDeleted: false,
  };
}

function createArrowElement(
  x: number,
  y: number,
  width: number,
  height: number,
  points: number[][]
) {
  const id = genId();
  return {
    id,
    angle: 0,
    type: "arrow",
    x,
    y,
    width,
    height,
    points,
    strokeColor: "#1a1a1a",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    roundness: { type: 2 },
    seed: Date.now(),
    version: 1,
    versionNonce: genId(),
    groupIds: [],
    boundElements: [],
    updated: Date.now(),
    link: null,
    locked: false,
    isDeleted: false,
    startBinding: { elementId: null, focus: 0.5, gap: 0 },
    endBinding: { elementId: null, focus: 0.5, gap: 0 },
    startArrowhead: null,
    endArrowhead: "arrow",
    elbows: [],
    text: "",
  };
}

export function createLectureTemplate() {
  const elements: any[] = [];
  let y = 50;

  // Title
  elements.push(createTextElement(100, y, "Lecture Title", 36, 1, 800, "#1a1a1a"));
  y += 60;

  // Subtitle
  elements.push(createTextElement(100, y, "Course Name • Date • Instructor", 18, 1, 800, "#52525b"));
  // Leave room for the first frame's label above the frame.
  y += 80;

  // Learning Objectives Frame
  const objFrame = createFrameElement(50, y, 900, 200, "Learning Objectives", "rgba(37, 99, 235, 0.05)");
  elements.push(objFrame);
  elements.push(createTextElement(70, y + 20, "By the end of this lecture, you will be able to:", 16, 1, 860));
  elements.push(createTextElement(70, y + 50, "• Objective 1: Understand key concepts", 16, 1, 860));
  elements.push(createTextElement(70, y + 80, "• Objective 2: Apply techniques to problems", 16, 1, 860));
  elements.push(createTextElement(70, y + 110, "• Objective 3: Analyze real-world examples", 16, 1, 860));
  y += 200 + FRAME_LABEL_GAP;

  // Agenda Frame
  const agendaFrame = createFrameElement(50, y, 900, 180, "Agenda", "rgba(34, 197, 94, 0.05)");
  elements.push(agendaFrame);
  elements.push(createTextElement(70, y + 20, "1. Introduction (10 min)", 16, 1, 860));
  elements.push(createTextElement(70, y + 50, "2. Core Concepts (25 min)", 16, 1, 860));
  elements.push(createTextElement(70, y + 80, "3. Examples & Practice (20 min)", 16, 1, 860));
  elements.push(createTextElement(70, y + 110, "4. Q&A / Discussion (10 min)", 16, 1, 860));
  elements.push(createTextElement(70, y + 140, "5. Summary & Next Steps (5 min)", 16, 1, 860));
  y += 180 + FRAME_LABEL_GAP;

  // Content Sections
  for (let i = 1; i <= 3; i++) {
    const sectionFrame = createFrameElement(50, y, 900, 250, `Section ${i}: Topic Name`, i % 2 === 0 ? "rgba(168, 85, 247, 0.05)" : "rgba(251, 146, 60, 0.05)");
    elements.push(sectionFrame);
    elements.push(createTextElement(70, y + 20, `Key Concept ${i}`, 24, 1, 860, "#1a1a1a"));
    elements.push(createTextElement(70, y + 60, "Main idea explanation goes here. Add your content, diagrams, and examples.", 16, 1, 860));
    elements.push(createTextElement(70, y + 100, "• Supporting point 1", 16, 1, 860));
    elements.push(createTextElement(70, y + 130, "• Supporting point 2", 16, 1, 860));
    elements.push(createTextElement(70, y + 160, "Example / Diagram space →", 16, 1, 860, "#2563eb"));
    y += 250 + FRAME_LABEL_GAP;
  }

  // Summary Frame
  const summaryFrame = createFrameElement(50, y, 900, 180, "Summary & Key Takeaways", "rgba(239, 68, 68, 0.05)");
  elements.push(summaryFrame);
  elements.push(createTextElement(70, y + 20, "Key Takeaways:", 20, 1, 860));
  elements.push(createTextElement(70, y + 55, "• Takeaway 1", 16, 1, 860));
  elements.push(createTextElement(70, y + 85, "• Takeaway 2", 16, 1, 860));
  elements.push(createTextElement(70, y + 115, "• Takeaway 3", 16, 1, 860));
  y += 180 + FRAME_LABEL_GAP;

  // Next Steps
  elements.push(createTextElement(100, y, "Next Steps / Homework", 24, 1, 800, "#1a1a1a"));
  elements.push(createTextElement(100, y + 40, "• Reading assignment", 16, 1, 800));
  elements.push(createTextElement(100, y + 70, "• Practice problems", 16, 1, 800));
  elements.push(createTextElement(100, y + 100, "• Next lecture preview", 16, 1, 800));

  return elements;
}

export function createLessonPlanTemplate() {
  const elements: any[] = [];
  let y = 50;

  elements.push(createTextElement(100, y, "Lesson Plan", 36, 1, 800));
  y += 60;

  elements.push(createTextElement(100, y, "Grade/Subject: ________   Duration: ________   Date: ________", 16, 1, 800, "#52525b"));
  // Leave room for the first frame's label above the frame.
  y += 80;

  // Learning Objectives
  const objFrame = createFrameElement(50, y, 400, 300, "Learning Objectives", "rgba(37, 99, 235, 0.05)");
  elements.push(objFrame);
  elements.push(createTextElement(70, y + 20, "Students will be able to:", 16, 1, 360));
  elements.push(createTextElement(70, y + 50, "1.", 16, 1, 360));
  elements.push(createTextElement(70, y + 80, "2.", 16, 1, 360));
  elements.push(createTextElement(70, y + 110, "3.", 16, 1, 360));

  // Standards
  const stdFrame = createFrameElement(480, y, 400, 300, "Standards Alignment", "rgba(34, 197, 94, 0.05)");
  elements.push(stdFrame);
  elements.push(createTextElement(500, y + 20, "CCSS / NGSS / State Standards:", 16, 1, 360));
  elements.push(createTextElement(500, y + 50, "• Standard 1", 16, 1, 360));
  elements.push(createTextElement(500, y + 80, "• Standard 2", 16, 1, 360));

  y += 300 + FRAME_LABEL_GAP;

  // Materials
  const matFrame = createFrameElement(50, y, 900, 150, "Materials & Resources", "rgba(168, 85, 247, 0.05)");
  elements.push(matFrame);
  elements.push(createTextElement(70, y + 20, "• Textbook pages", 16, 1, 860));
  elements.push(createTextElement(70, y + 50, "• Handouts / Worksheets", 16, 1, 860));
  elements.push(createTextElement(70, y + 80, "• Technology / Digital tools", 16, 1, 860));
  elements.push(createTextElement(70, y + 110, "• Manipulatives / Lab equipment", 16, 1, 860));

  y += 150 + FRAME_LABEL_GAP;

  // Lesson Sequence
  const seqFrame = createFrameElement(50, y, 900, 400, "Lesson Sequence", "rgba(251, 146, 60, 0.05)");
  elements.push(seqFrame);
  elements.push(createTextElement(70, y + 20, "Time", 16, 1, 100, "#52525b"));
  elements.push(createTextElement(180, y + 20, "Activity", 16, 1, 300, "#52525b"));
  elements.push(createTextElement(500, y + 20, "Teacher Actions", 16, 1, 200, "#52525b"));
  elements.push(createTextElement(720, y + 20, "Student Actions", 16, 1, 200, "#52525b"));

  const rows = [
    ["5 min", "Warm-up / Hook", "Activate prior knowledge", "Respond, recall"],
    ["10 min", "Direct Instruction", "Model, explain, demonstrate", "Listen, take notes"],
    ["15 min", "Guided Practice", "Scaffold, question, support", "Practice with help"],
    ["15 min", "Independent Practice", "Monitor, feedback", "Apply independently"],
    ["5 min", "Closure / Exit Ticket", "Summarize, assess", "Reflect, respond"],
  ];

  rows.forEach((row, i) => {
    const ry = y + 50 + i * 45;
    elements.push(createTextElement(70, ry, row[0], 14, 1, 100));
    elements.push(createTextElement(180, ry, row[1], 14, 1, 300));
    elements.push(createTextElement(500, ry, row[2], 14, 1, 200));
    elements.push(createTextElement(720, ry, row[3], 14, 1, 200));
  });

  y += 400 + FRAME_LABEL_GAP;

  // Assessment
  const assessFrame = createFrameElement(50, y, 900, 180, "Assessment", "rgba(239, 68, 68, 0.05)");
  elements.push(assessFrame);
  elements.push(createTextElement(70, y + 20, "Formative:", 16, 1, 860));
  elements.push(createTextElement(70, y + 50, "• Observation during practice", 16, 1, 860));
  elements.push(createTextElement(70, y + 80, "• Exit ticket question", 16, 1, 860));
  elements.push(createTextElement(70, y + 110, "Summative: ________", 16, 1, 860));

  y += 180 + FRAME_LABEL_GAP;

  // Differentiation
  const diffFrame = createFrameElement(50, y, 900, 150, "Differentiation", "rgba(168, 85, 247, 0.05)");
  elements.push(diffFrame);
  elements.push(createTextElement(70, y + 20, "Extension: ________", 16, 1, 860));
  elements.push(createTextElement(70, y + 50, "Support: ________", 16, 1, 860));
  elements.push(createTextElement(70, y + 80, "ELL/IEP Accommodations: ________", 16, 1, 860));

  return elements;
}

export function createPresentationTemplate() {
  const elements: any[] = [];
  let y = 50;

  // Title Slide Frame
  const titleFrame = createFrameElement(100, y, 800, 500, "Slide 1: Title Slide", "rgba(37, 99, 235, 0.05)");
  elements.push(titleFrame);
  elements.push(createTextElement(150, y + 150, "Presentation Title", 48, 1, 700));
  elements.push(createTextElement(150, y + 220, "Subtitle / Tagline", 24, 1, 700, "#52525b"));
  elements.push(createTextElement(150, y + 300, "Presenter Name • Date • Event", 18, 1, 700, "#71717a"));
  y += 500 + FRAME_LABEL_GAP;

  // Agenda Slide
  const agendaFrame = createFrameElement(100, y, 800, 400, "Slide 2: Agenda", "rgba(34, 197, 94, 0.05)");
  elements.push(agendaFrame);
  elements.push(createTextElement(150, y + 50, "Agenda", 36, 1, 700));
  const agendaItems = ["Introduction", "Background", "Key Points", "Demo / Examples", "Conclusion", "Q&A"];
  agendaItems.forEach((item, i) => {
    elements.push(createTextElement(200, y + 120 + i * 45, `${i + 1}. ${item}`, 20, 1, 600));
  });
  y += 400 + FRAME_LABEL_GAP;

  // Content Slides (3 slides)
  for (let i = 1; i <= 3; i++) {
    const slideFrame = createFrameElement(100, y, 800, 450, `Slide ${i + 2}: Section Title`, i % 2 === 0 ? "rgba(168, 85, 247, 0.05)" : "rgba(251, 146, 60, 0.05)");
    elements.push(slideFrame);
    elements.push(createTextElement(150, y + 50, `Section ${i} Title`, 32, 1, 700));
    elements.push(createTextElement(150, y + 120, "• Key point 1", 20, 1, 700));
    elements.push(createTextElement(150, y + 160, "• Key point 2", 20, 1, 700));
    elements.push(createTextElement(150, y + 200, "• Key point 3", 20, 1, 700));
    elements.push(createTextElement(150, y + 260, "Visual / Diagram space →", 18, 1, 700, "#2563eb"));
    elements.push(createTextElement(150, y + 380, "Speaker Notes: Add your talking points here", 14, 1, 700, "#a3a3a3"));
    y += 450 + FRAME_LABEL_GAP;
  }

  // Conclusion Slide
  const concludeFrame = createFrameElement(100, y, 800, 400, "Slide 6: Conclusion", "rgba(239, 68, 68, 0.05)");
  elements.push(concludeFrame);
  elements.push(createTextElement(150, y + 80, "Key Takeaways", 36, 1, 700));
  elements.push(createTextElement(150, y + 150, "• Takeaway 1", 20, 1, 700));
  elements.push(createTextElement(150, y + 190, "• Takeaway 2", 20, 1, 700));
  elements.push(createTextElement(150, y + 230, "• Takeaway 3", 20, 1, 700));
  elements.push(createTextElement(150, y + 300, "Thank you! Questions?", 24, 1, 700, "#2563eb"));
  y += 400 + FRAME_LABEL_GAP;

  // Contact Slide
  const contactFrame = createFrameElement(100, y, 800, 200, "Slide 7: Contact / Next Steps", "rgba(168, 85, 247, 0.05)");
  elements.push(contactFrame);
  elements.push(createTextElement(150, y + 50, "Next Steps", 28, 1, 700));
  elements.push(createTextElement(150, y + 100, "• Action item 1", 18, 1, 700));
  elements.push(createTextElement(150, y + 130, "• Follow-up meeting / resources", 18, 1, 700));

  return elements;
}

export function createKanbanTemplate() {
  const elements: any[] = [];
  const columns = [
    { title: "To Do", color: "#ef4444", bg: "rgba(239, 68, 68, 0.1)", x: 50 },
    { title: "In Progress", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.1)", x: 370 },
    { title: "Review", color: "#3b82f6", bg: "rgba(59, 130, 246, 0.1)", x: 690 },
    { title: "Done", color: "#22c55e", bg: "rgba(34, 197, 94, 0.1)", x: 1010 },
  ];

  let y = 50;
  elements.push(createTextElement(100, y, "Kanban Board", 36, 1, 800));
  y += 64;

  columns.forEach((col, colIndex) => {
    // Column header
    const headerFrame = createFrameElement(col.x, y, 280, 60, "", col.bg);
    elements.push(headerFrame);
    elements.push(createTextElement(col.x + 20, y + 15, col.title, 20, 1, 240, col.color));

    // Cards
    const cardCount = colIndex === 0 ? 4 : colIndex === 1 ? 3 : colIndex === 2 ? 2 : 1;
    for (let i = 0; i < cardCount; i++) {
      const cardY = y + 80 + i * 110;
      const cardFrame = createRectangleElement(col.x + 10, cardY, 260, 90, col.color, col.bg);
      elements.push(cardFrame);
      elements.push(createTextElement(col.x + 20, cardY + 15, `Task ${colIndex * 4 + i + 1}`, 16, 1, 240));
      elements.push(createTextElement(col.x + 20, cardY + 40, "Description goes here...", 14, 1, 240, "#52525b"));
    }

    // Add card button
    const addCardY = y + 80 + cardCount * 110;
    elements.push(createTextElement(col.x + 20, addCardY + 10, "+ Add Card", 14, 1, 240, "#2563eb"));
  });

  return elements;
}

export function createRetrospectiveTemplate() {
  const elements: any[] = [];
  const columns = [
    { title: "✅ What Went Well", color: "#22c55e", bg: "rgba(34, 197, 94, 0.1)", x: 50 },
    { title: "❌ What Didn't Go Well", color: "#ef4444", bg: "rgba(239, 68, 68, 0.1)", x: 400 },
    { title: "💡 Ideas / Improvements", color: "#3b82f6", bg: "rgba(59, 130, 246, 0.1)", x: 750 },
    { title: "🎯 Action Items", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.1)", x: 1100 },
  ];

  let y = 50;
  elements.push(createTextElement(100, y, "Sprint Retrospective", 36, 1, 800));
  elements.push(createTextElement(100, y + 40, "Team: ________   Sprint: ________   Date: ________", 16, 1, 800, "#52525b"));
  y += 128;

  columns.forEach((col) => {
    const colFrame = createFrameElement(col.x, y, 300, 500, "", col.bg);
    elements.push(colFrame);
    elements.push(createTextElement(col.x + 20, y + 20, col.title, 18, 1, 260, col.color));

    // Sticky note placeholders
    for (let i = 0; i < 4; i++) {
      const noteY = y + 60 + i * 100;
      const noteFrame = createRectangleElement(col.x + 20, noteY, 260, 80, col.color, col.bg);
      elements.push(noteFrame);
      elements.push(createTextElement(col.x + 30, noteY + 10, "Add your thoughts here...", 14, 1, 240, "#71717a"));
    }
  });

  // Action items section at bottom
  y += 550;
  elements.push(createTextElement(100, y, "Action Items", 28, 1, 800));
  elements.push(createTextElement(100, y + 40, "Owner | Action | Due Date | Status", 16, 1, 800, "#52525b"));
  for (let i = 0; i < 3; i++) {
    elements.push(createTextElement(100, y + 70 + i * 35, `${i + 1}. [Name] — [Action] — [Date] — [ ]`, 16, 1, 800));
  }

  return elements;
}

export function createFlowchartTemplate() {
  const elements: any[] = [];
  let y = 100;

  elements.push(createTextElement(100, 30, "Flowchart Template", 36, 1, 800));

  // Start
  const startId = genId();
  elements.push({
    ...createRectangleElement(400, y, 180, 80, "#22c55e", "rgba(34, 197, 94, 0.2)"),
    id: startId,
    type: "rectangle",
  });
  elements.push(createTextElement(420, y + 20, "Start", 20, 1, 140, "#22c55e"));

  // Arrow down
  const arrow1Id = genId();
  elements.push({
    ...createArrowElement(490, y + 80, 0, 80, [[0, 0], [0, 80]]),
    id: arrow1Id,
    type: "arrow",
  });

  // Process 1
  y += 180;
  const proc1Id = genId();
  elements.push({
    ...createRectangleElement(300, y, 250, 80, "#3b82f6", "rgba(59, 130, 246, 0.2)"),
    id: proc1Id,
    type: "rectangle",
  });
  elements.push(createTextElement(310, y + 20, "Process Step 1", 18, 1, 230));

  // Arrow down
  const arrow2Id = genId();
  elements.push({
    ...createArrowElement(425, y + 80, 0, 80, [[0, 0], [0, 80]]),
    id: arrow2Id,
    type: "arrow",
  });

  // Decision
  y += 180;
  const decisionId = genId();
  // Diamond shape using rectangle with high roundness
  elements.push({
    ...createRectangleElement(350, y, 150, 150, "#f59e0b", "rgba(245, 158, 11, 0.2)"),
    id: decisionId,
    type: "diamond",
    roundness: null,
  });
  elements.push(createTextElement(360, y + 50, "Decision?", 18, 1, 130, "#f59e0b"));

  // Yes arrow
  const yesArrowId = genId();
  elements.push({
    ...createArrowElement(425, y + 150, 150, 0, [[0, 0], [150, 0]]),
    id: yesArrowId,
    type: "arrow",
  });
  elements.push(createTextElement(500, y + 120, "Yes", 14, 1, 60, "#22c55e"));

  // No arrow
  const noArrowId = genId();
  elements.push({
    ...createArrowElement(350, y + 75, 0, -150, [[0, 0], [0, -150]]),
    id: noArrowId,
    type: "arrow",
  });
  elements.push(createTextElement(360, y - 80, "No", 14, 1, 60, "#ef4444"));

  // Yes path - Process 2
  const proc2Id = genId();
  elements.push({
    ...createRectangleElement(550, y, 250, 80, "#3b82f6", "rgba(59, 130, 246, 0.2)"),
    id: proc2Id,
    type: "rectangle",
  });
  elements.push(createTextElement(560, y + 20, "Process if Yes", 18, 1, 230));

  // No path - Process 3
  const proc3Id = genId();
  elements.push({
    ...createRectangleElement(100, y, 200, 80, "#ef4444", "rgba(239, 68, 68, 0.2)"),
    id: proc3Id,
    type: "rectangle",
  });
  elements.push(createTextElement(110, y + 20, "Process if No", 18, 1, 180));

  // End
  y += 250;
  const endId = genId();
  elements.push({
    ...createRectangleElement(400, y, 180, 80, "#ef4444", "rgba(239, 68, 68, 0.2)"),
    id: endId,
    type: "rectangle",
  });
  elements.push(createTextElement(420, y + 20, "End", 20, 1, 140, "#ef4444"));

  return elements;
}

export function createMindMapTemplate() {
  const elements: any[] = [];
  const centerX = 600;
  const centerY = 350;
  const radius = 200;

  elements.push(createTextElement(100, 30, "Mind Map Template", 36, 1, 800));

  // Central node
  const centerId = genId();
  elements.push({
    ...createRectangleElement(centerX - 125, centerY - 60, 250, 120, "#2563eb", "rgba(37, 99, 235, 0.2)"),
    id: centerId,
    type: "rectangle",
    roundness: { type: 3 },
  });
  elements.push(createTextElement(centerX - 100, centerY, "Central Topic", 24, 1, 200, "#2563eb"));

  // Branch topics
  const branches = [
    { angle: -135, label: "Branch 1", color: "#ef4444" },
    { angle: -90, label: "Branch 2", color: "#f59e0b" },
    { angle: -45, label: "Branch 3", color: "#22c55e" },
    { angle: 45, label: "Branch 4", color: "#3b82f6" },
    { angle: 90, label: "Branch 5", color: "#a855f7" },
    { angle: 135, label: "Branch 6", color: "#ec4899" },
  ];

  branches.forEach((branch, i) => {
    const rad = (branch.angle * Math.PI) / 180;
    const x = centerX + Math.cos(rad) * radius;
    const y = centerY + Math.sin(rad) * radius;

    // Branch node
    const nodeId = genId();
    elements.push({
      ...createRectangleElement(x - 100, y - 50, 200, 100, branch.color, `rgba(${hexToRgb(branch.color)}, 0.2)`),
      id: nodeId,
      type: "rectangle",
      roundness: { type: 3 },
    });
    elements.push(createTextElement(x - 80, y, branch.label, 18, 1, 160, branch.color));

    // Connection line from center
    const lineId = genId();
    elements.push({
      ...createArrowElement(centerX, centerY, x - centerX, y - centerY, [
        [0, 0],
        [x - centerX, y - centerY],
      ]),
      id: lineId,
      type: "arrow",
      strokeColor: branch.color,
      startArrowhead: null,
      endArrowhead: "arrow",
    });

    // Sub-branches
    for (let j = 0; j < 2; j++) {
      const subAngle = branch.angle + (j === 0 ? -20 : 20);
      const subRad = (subAngle * Math.PI) / 180;
      const subX = x + Math.cos(subRad) * 150;
      const subY = y + Math.sin(subRad) * 150;

      const subId = genId();
      elements.push({
        ...createRectangleElement(subX - 80, subY - 40, 160, 80, branch.color, `rgba(${hexToRgb(branch.color)}, 0.1)`),
        id: subId,
        type: "rectangle",
        roundness: { type: 3 },
      });
      elements.push(createTextElement(subX - 60, subY, `Sub ${i + 1}.${j + 1}`, 14, 1, 120, branch.color));

      // Sub connection
      const subLineId = genId();
      elements.push({
        ...createArrowElement(x, y, subX - x, subY - y, [
          [0, 0],
          [subX - x, subY - y],
        ]),
        id: subLineId,
        type: "arrow",
        strokeColor: branch.color,
        startArrowhead: null,
        endArrowhead: "arrow",
      });
    }
  });

  return elements;
}

export function hexToRgb(hex: string): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return "0, 0, 0";
  return `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`;
}
