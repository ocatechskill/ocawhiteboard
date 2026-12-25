import { useEffect, useRef, useState } from "react";
import { restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useFocusTrap } from "./useFocusTrap";
import {
  TEMPLATE_CANVAS_OFFSETS,
  createFlowchartTemplate,
  createKanbanTemplate,
  createLectureTemplate,
  createLessonPlanTemplate,
  createMindMapTemplate,
  createPresentationTemplate,
  createRetrospectiveTemplate,
} from "../desktop/templates";

type Template = {
  id: string;
  name: string;
  description: string;
  category: "education" | "presentation" | "meeting" | "diagram" | "blank";
  thumbnail: string; // SVG data URL or emoji
  createScene: (api: ExcalidrawImperativeAPI) => void;
};

type Props = {
  api: () => ExcalidrawImperativeAPI;
  onClose: () => void;
  onNewBlank: () => void;
  /**
   * Called before a template replaces the canvas. The app uses this to open a
   * fresh tab so existing drawings (dirty or saved) are never overwritten.
   * Return false to cancel.
   */
  onBeforeApply?: () => boolean | Promise<boolean>;
  /** Called after template elements have been inserted. */
  onApplied?: () => void;
};

const TEMPLATES: Template[] = [
  {
    id: "blank",
    name: "Blank Canvas",
    description: "Start with a clean slate",
    category: "blank",
    thumbnail: "📄",
    createScene: () => {}, // Empty scene
  },
  {
    id: "lecture",
    name: "Lecture Template",
    description: "Title, objectives, content sections, summary",
    category: "education",
    thumbnail: "📚",
    createScene: (api) => {
      insertTemplateElements(api, createLectureTemplate());
    },
  },
  {
    id: "lesson-plan",
    name: "Lesson Plan",
    description: "Objectives, materials, activities, assessment",
    category: "education",
    thumbnail: "📝",
    createScene: (api) => {
      insertTemplateElements(api, createLessonPlanTemplate());
    },
  },
  {
    id: "presentation",
    name: "Presentation Slides",
    description: "Title slide, content frames, speaker notes ready",
    category: "presentation",
    thumbnail: "🎬",
    createScene: (api) => {
      insertTemplateElements(api, createPresentationTemplate());
    },
  },
  {
    id: "kanban",
    name: "Kanban Board",
    description: "To Do, In Progress, Done columns",
    category: "meeting",
    thumbnail: "📋",
    createScene: (api) => {
      insertTemplateElements(api, createKanbanTemplate());
    },
  },
  {
    id: "retrospective",
    name: "Retrospective",
    description: "What went well, what to improve, action items",
    category: "meeting",
    thumbnail: "🔄",
    createScene: (api) => {
      insertTemplateElements(api, createRetrospectiveTemplate());
    },
  },
  {
    id: "flowchart",
    name: "Flowchart",
    description: "Process flow with decision diamonds",
    category: "diagram",
    thumbnail: "🔀",
    createScene: (api) => {
      insertTemplateElements(api, createFlowchartTemplate());
    },
  },
  {
    id: "mindmap",
    name: "Mind Map",
    description: "Central topic with branching ideas",
    category: "diagram",
    thumbnail: "🧠",
    createScene: (api) => {
      insertTemplateElements(api, createMindMapTemplate());
    },
  },
];

const CATEGORIES = [
  { id: "all", name: "All", icon: "📁" },
  { id: "education", name: "Education", icon: "📚" },
  { id: "presentation", name: "Presentation", icon: "🎬" },
  { id: "meeting", name: "Meeting", icon: "🤝" },
  { id: "diagram", name: "Diagram", icon: "📊" },
  { id: "blank", name: "Blank", icon: "📄" },
];

/** Normalize template elements to the current scene schema (angle, frameId,
 *  index, …) before inserting them. Raw literals lack fields Excalidraw's
 *  bounds math requires, which made fit-to-content produce a NaN zoom. */
function insertTemplateElements(
  api: ExcalidrawImperativeAPI,
  rawElements: readonly Record<string, unknown>[],
) {
  const elements = restoreElements(rawElements as any, null);
  api.updateScene({ elements });
  api.scrollToContent(elements, {
    fitToContent: true,
    animate: true,
    canvasOffsets: TEMPLATE_CANVAS_OFFSETS,
  });
}

export function TemplateGallery({
  api,
  onClose,
  onNewBlank,
  onBeforeApply,
  onApplied,
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [hoveredTemplate, setHoveredTemplate] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  useFocusTrap(overlayRef);

  // Escape closes the gallery.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const current = CATEGORIES.findIndex((cat) => cat.id === selectedCategory);
    let next = current;
    if (event.key === "ArrowLeft") next = (current - 1 + CATEGORIES.length) % CATEGORIES.length;
    else if (event.key === "ArrowRight") next = (current + 1) % CATEGORIES.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = CATEGORIES.length - 1;
    setSelectedCategory(CATEGORIES[next].id);
    window.requestAnimationFrame(() => {
      overlayRef.current
        ?.querySelectorAll<HTMLButtonElement>(".template-category-tab")
        [next]?.focus();
    });
  };

  const filteredTemplates = selectedCategory === "all"
    ? TEMPLATES
    : TEMPLATES.filter((t) => t.category === selectedCategory);

  const handleTemplateClick = async (template: Template) => {
    if (applying) return;
    if (template.id === "blank") {
      onNewBlank();
      onClose();
      return;
    }
    setApplying(true);
    try {
      const allowed = (await onBeforeApply?.()) ?? true;
      if (!allowed) return;
      template.createScene(api());
      onApplied?.();
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      ref={overlayRef}
      className="template-gallery-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Template gallery"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="template-gallery"
        tabIndex={-1}
        data-autofocus
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="template-gallery-brand">
          <img className="brand-welcome-logo" src="/icons/appIcon.svg" alt="" />
          <span className="brand-welcome-name">ocawhiteboard</span>
        </div>

        {/* Category Tabs */}
        <div className="template-categories" role="tablist" aria-label="Template categories" onKeyDown={handleTabKeyDown}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              id={`template-tab-${cat.id}`}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat.id}
              aria-controls="template-grid"
              tabIndex={selectedCategory === cat.id ? 0 : -1}
              className={`template-category-tab ${selectedCategory === cat.id ? "active" : ""}`}
              onClick={() => setSelectedCategory(cat.id)}
            >
              <span className="template-category-icon">{cat.icon}</span>
              <span className="template-category-name">{cat.name}</span>
            </button>
          ))}
        </div>

        {/* Template Grid */}
        <div
          id="template-grid"
          className="template-grid"
          role="tabpanel"
          aria-labelledby={`template-tab-${selectedCategory}`}
        >
          {filteredTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`template-card ${hoveredTemplate === template.id ? "hovered" : ""}`}
              onClick={() => void handleTemplateClick(template)}
              onMouseEnter={() => setHoveredTemplate(template.id)}
              onMouseLeave={() => setHoveredTemplate(null)}
              disabled={applying}
            >
              <div className="template-thumbnail">
                <span className="template-thumbnail-icon">{template.thumbnail}</span>
              </div>
              <div className="template-info">
                <h3 className="template-name">{template.name}</h3>
                <p className="template-description">{template.description}</p>
              </div>
              <div className="template-action">
                {template.id === "blank" ? "New" : "Use Template"}
              </div>
            </button>
          ))}
        </div>

        <div className="template-footer">
          <p>Press <kbd>Esc</kbd> to close • Click outside to dismiss</p>
        </div>
      </div>
    </div>
  );
}
