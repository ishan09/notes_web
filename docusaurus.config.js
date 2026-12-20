// @ts-check
const { themes: prismThemes } = require('prism-react-renderer');

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Software Dev Interview Prep',
  tagline: 'A comprehensive guide for senior engineering interviews',
  favicon: 'img/favicon.ico',

  url: 'https://ishan09.github.io',
  baseUrl: '/notes_web/',

  organizationName: 'ishan09',
  projectName: 'notes_web',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  // Treat .md files as CommonMark (not MDX) to avoid parse errors
  // from angle brackets and {expressions} in java_prep content
  markdown: {
    format: 'md',
    mermaid: true,
  },

  // Swipe horizontally to open or close the sidebar on touch screens
  clientModules: [require.resolve('./src/clientModules/swipeSidebar.js')],

  themes: [
    '@docusaurus/theme-mermaid',
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      /** @type {import('@easyops-cn/docusaurus-search-local').PluginOptions} */
      ({
        hashed: true,
        docsRouteBasePath: 'docs',
        indexBlog: false,
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
      }),
    ],
  ],

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: require.resolve('./sidebars.js'),
          routeBasePath: 'docs',
          editUrl: 'https://github.com/ishan09/notes_web/edit/main/',
          showLastUpdateTime: true,
          showLastUpdateAuthor: true,
        },
        blog: false,
        theme: {
          customCss: require.resolve('./src/css/custom.css'),
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 4 },
      // Desktop sidebar can be collapsed (button, or swipe left on touch screens)
      docs: { sidebar: { hideable: true } },
      mermaid: {
        theme: { light: 'neutral', dark: 'dark' },
        options: {
          fontSize: 14,
        },
      },
      navbar: {
        title: 'Dev Interview Prep',
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: 'Docs',
          },
          {
            href: 'https://github.com/ishan09/notes_web',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'dark',
        copyright: `Copyright © ${new Date().getFullYear()} Ishan Sharma. Built with Docusaurus.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
        additionalLanguages: ['java', 'python', 'bash', 'yaml', 'kotlin', 'elixir'],
      },
    }),
};

module.exports = config;
