import { FileText, FileSpreadsheet, Presentation, FileType2, PanelsTopLeft, LayoutTemplate, Palette, PenTool, Type, Image, Video, Box, Cuboid, Gamepad2, Braces, CodeXml, Terminal, Database, ChartNoAxesCombined, BrainCircuit, Cpu, Workflow, BookOpenText, NotebookPen, Search, BriefcaseBusiness, Megaphone, ChartPie, Cloud, Blocks, Layers3, MousePointer2, SlidersHorizontal, Component, Atom, Package, Network, Globe, BookMarked } from 'lucide-react';

// Match the specific workflow before falling back to its broad category.
const rules = [
  [/\b(pdf)\b/i, FileType2], [/\b(xlsx|excel|spreadsheet|sheets)\b/i, FileSpreadsheet],
  [/\b(pptx|powerpoint|slides|presentation)\b/i, Presentation], [/\b(docx|word)\b/i, FileText],
  [/figma|illustrator|vector|icon/, PenTool], [/typograph|font|typeface/, Type],
  [/photo|image|illustrat|graphic/, Image], [/video|motion|animation|premiere|after-effects/, Video],
  [/blender|3d|cad|print|modeling/, Cuboid], [/unity|unreal|roblox|game/, Gamepad2],
  [/frontend|web-design|website|landing/, PanelsTopLeft], [/ui-ux|ux-|user-experience|interaction/, MousePointer2],
  [/design-system|component|storybook/, Component], [/design|palette|brand/, Palette],
  [/react|nextjs|next-js/, Atom], [/typescript|javascript|python|programming|code/, Braces],
  [/terminal|cli|shell/, Terminal], [/api|integration|sdk/, Blocks], [/cloud|azure|aws|deploy/, Cloud],
  [/workflow|automation|pipeline/, Workflow], [/database|sql|postgres/, Database],
  [/visualiz|chart|dashboard/, ChartNoAxesCombined], [/analytics|statistics|data/, ChartPie],
  [/machine-learning|llm|model|inference|ai-|agent/, BrainCircuit],
  [/research|literature|citation|academic/, BookOpenText], [/search|discover|find/, Search],
  [/writing|editorial|copywriting|content/, NotebookPen], [/marketing|campaign|seo/, Megaphone],
  [/business|finance|sales|customer/, BriefcaseBusiness], [/web|browser/, Globe],
];
const fallback = { Design: LayoutTemplate, Documents: FileText, Data: Database, 'AI & ML': Cpu,
  'Games & 3D': Box, Business: BriefcaseBusiness, Research: BookMarked, Development: CodeXml,
  Writing: NotebookPen, General: Layers3 };
export function skillIcon(skill) {
  const name = String(skill.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return rules.find(([pattern]) => pattern.test(name))?.[1] || fallback[skill.category] || Package;
}
