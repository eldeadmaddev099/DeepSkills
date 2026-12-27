export const collections = [
  { id: 'web', name: 'Web design', category: 'Design', description: 'Interface design, design guidelines and frontend craft.', terms: ['frontend-design','web-design-guidelines','premium-frontend-ui'] },
  { id: 'office', name: 'Office documents', category: 'Documents', description: 'Workflows for reports, presentations and spreadsheets.', terms: ['pdf','docx','pptx','xlsx'] },
  { id: 'react', name: 'React development', category: 'Development', description: 'React and Next.js implementation practices.', terms: ['vercel-react-best-practices','react-best-practices','next-best-practices'] },
  { id: 'data', name: 'Data analysis', category: 'Data', description: 'Analyze, visualize and present structured data.', terms: ['data-analysis','analyze-data','visualize-data','data-visualization'] },
  { id: 'research', name: 'Research & writing', category: 'Research', description: 'Research, source synthesis and editorial workflows.', terms: ['research','academic-writing','technical-writing'] },
  { id: '3d', name: '3D & animation', category: 'Games & 3D', description: 'Modeling, animation and creative production.', terms: ['3d-printing','blender','animation'] },
];
export function getCollections(db) {
  const lookup = db.prepare('SELECT * FROM skills WHERE lower(name)=lower(?) ORDER BY source LIMIT 1');
  return collections.map(({ terms, ...c }) => ({ ...c, skills: terms.map(t => lookup.get(t)).filter(Boolean) }));
}
