/**
 * Curated canonical skill vocabulary aligned with candidateProfile.schema.js
 * (`technical`, `soft`, `tools`, `languages`) so Phase 3 (Job Matching) can
 * compare `job.skills.required` / `job.skills.preferred` against
 * `profile.skills.technical`, `soft`, `tools`, and `languages` without
 * translation tables.
 */

const TECHNICAL_SKILLS = new Set([
    'javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'go', 'golang',
    'rust', 'ruby', 'php', 'swift', 'kotlin', 'scala', 'r', 'sql', 'nosql',
    'html', 'css', 'sass', 'scss', 'tailwind css', 'react', 'next.js', 'vue',
    'angular', 'svelte', 'node.js', 'express', 'nestjs', 'django', 'flask',
    'fastapi', 'spring boot', 'asp.net', 'graphql', 'rest api', 'grpc',
    'microservices', 'mongodb', 'postgresql', 'mysql', 'redis', 'elasticsearch',
    'sqlite', 'dynamodb', 'firebase', 'prisma', 'mongoose', 'machine learning',
    'deep learning', 'nlp', 'computer vision', 'pytorch', 'tensorflow',
    'scikit-learn', 'pandas', 'numpy', 'langchain', 'langgraph', 'llm',
    'data structures', 'algorithms', 'system design', 'oop', 'unit testing',
    'integration testing', 'ci/cd', 'devops', 'linux', 'networking', 'cybersecurity'
]);

const SOFT_SKILLS = new Set([
    'communication', 'teamwork', 'collaboration', 'problem solving',
    'critical thinking', 'leadership', 'mentoring', 'time management',
    'adaptability', 'ownership', 'stakeholder management', 'presentation',
    'agile', 'scrum', 'attention to detail', 'analytical thinking',
    'conflict resolution', 'cross-functional collaboration'
]);

const TOOL_SKILLS = new Set([
    'git', 'github', 'gitlab', 'bitbucket', 'docker', 'kubernetes', 'terraform',
    'ansible', 'jenkins', 'github actions', 'aws', 'azure', 'gcp',
    'google cloud', 'vercel', 'netlify', 'heroku', 'nginx', 'apache',
    'kafka', 'rabbitmq', 'jira', 'confluence', 'figma', 'postman', 'swagger',
    'playwright', 'puppeteer', 'jest', 'cypress', 'selenium', 'webpack', 'vite',
    'prometheus', 'grafana', 'datadog', 'sentry', 'vs code'
]);

const LANGUAGE_SKILLS = new Set([
    'english', 'hindi', 'spanish', 'french', 'german', 'mandarin', 'japanese',
    'korean', 'portuguese', 'arabic'
]);

const ALL_KNOWN_SKILLS = new Set([
    ...TECHNICAL_SKILLS,
    ...SOFT_SKILLS,
    ...TOOL_SKILLS,
    ...LANGUAGE_SKILLS
]);

module.exports = {
    TECHNICAL_SKILLS,
    SOFT_SKILLS,
    TOOL_SKILLS,
    LANGUAGE_SKILLS,
    ALL_KNOWN_SKILLS
};
