/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Editorial dark palette tokens
        canvas: '#0B0D12',
        surface: {
          DEFAULT: '#12151C',
          light: '#12151C',
          dark: '#12151C',
        },
        elevated: '#181C26',
        hairline: 'rgba(255, 255, 255, 0.07)',
        ink: '#F5F7FA',
        muted: '#8E95A5',
        accent: {
          DEFAULT: '#6366F1',
          hover: '#7578F5',
          soft: 'rgba(99, 102, 241, 0.14)',
        },
        gold: {
          DEFAULT: '#E5A93C',
          soft: 'rgba(229, 169, 60, 0.14)',
        },
        // Backwards-compatible aliases for unedited screens
        primary: {
          DEFAULT: '#6366F1',
          dark: '#4F46E5',
        },
        secondary: '#4F46E5',
        background: {
          light: '#0B0D12',
          dark: '#0B0D12',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        'xl': '0.875rem',
        '2xl': '1.25rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        editorial: '0 24px 60px -20px rgba(0, 0, 0, 0.75)',
        card: '0 10px 30px -12px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
};
