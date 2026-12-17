/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif']
      },
      colors: {
        primary: {
          50: '#edf7fb',
          100: '#d3ebf5',
          200: '#a8d7eb',
          300: '#70bcdb',
          400: '#399ec6',
          500: '#1682ae',
          600: '#126d92',
          700: '#0e5876',
          800: '#0a4660',
          900: '#08364b'
        },
        accent: {
          50: '#fffbeb',
          100: '#fef3c7',
          500: '#f59e0b',
          600: '#d97706'
        }
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.05)',
        'card-hover': '0 4px 12px rgba(16, 24, 40, 0.08)'
      }
    }
  },
  plugins: []
};
