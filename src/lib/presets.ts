/* =============================================
   PrintFlow — Print Presets
   One-click preset configurations
   ============================================= */

import type { PrintPreset } from "./types";

export const PRINT_PRESETS: PrintPreset[] = [
  {
    id: "notes",
    name: "Notes",
    description: "Perfect for lecture notes and study material",
    icon: "BookOpen",
    config: {
      paperSize: "A4",
      colorMode: "BW",
      sides: "DOUBLE",
      orientation: "AUTO",
      pageSelection: "ALL",
    },
    services: [],
  },
  {
    id: "assignment",
    name: "Assignment",
    description: "Standard assignment submission format",
    icon: "FileText",
    config: {
      paperSize: "A4",
      colorMode: "BW",
      sides: "SINGLE",
      orientation: "AUTO",
      pageSelection: "ALL",
    },
    services: ["STAPLING"],
  },
  {
    id: "project-report",
    name: "Project Report",
    description: "Professional report with color cover and binding",
    icon: "Briefcase",
    config: {
      paperSize: "A4",
      colorMode: "BW",
      sides: "SINGLE",
      orientation: "AUTO",
      pageSelection: "ALL",
    },
    services: ["SPIRAL_BINDING"],
  },
  {
    id: "resume",
    name: "Resume",
    description: "High quality color printing for your CV",
    icon: "User",
    config: {
      paperSize: "A4",
      colorMode: "COLOR",
      sides: "SINGLE",
      orientation: "AUTO",
      pageSelection: "ALL",
    },
    services: [],
  },
];
