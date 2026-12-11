import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'src/**/*.{js,ts,jsx,tsx}')
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif']
      },
      colors: {
        brand: {
          50: '#fdf9ec',
          100: '#fbf0d1',
          400: '#dfb152',
          500: '#c9922c',
          600: '#ab761c',
          700: '#855712',
          900: '#3b2409'
        },
        gold: {
          50: '#fdf9ec',
          100: '#fbf0d1',
          200: '#f5de9f',
          300: '#ecc86e',
          400: '#dfb152',
          500: '#c9922c',
          600: '#ab761c',
          700: '#855712',
          800: '#5e3c0e',
          900: '#3b2409',
          950: '#211304'
        },
        amethyst: {
          50: '#f7f2fd',
          100: '#ede0fb',
          200: '#dac0f7',
          300: '#c093f0',
          400: '#a263e6',
          500: '#823fd1',
          600: '#6828b3',
          700: '#521c90',
          800: '#3a1368',
          900: '#230a42',
          950: '#110422'
        },
        slate: {
          50: '#fdfbff',
          100: '#faf6ff',
          200: '#efe7f7',
          300: '#dcd0ec',
          400: '#b8a5d1',
          500: '#7c5ea3',
          600: '#583585',
          700: '#391c5e',
          800: '#24113d',
          900: '#140926',
          950: '#0a0414'
        }
      }
    }
  },
  plugins: []
}
