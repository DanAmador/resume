import { countPage, isCounted, setCounted } from './count';

countPage();

const button = document.querySelector('button')!;
const status = document.querySelector('[role=status]')!;

const label = () => { button.textContent = isCounted() ? "Don't count my visits" : 'Count my visits again'; };

button.addEventListener('click', () => {
  try {
    setCounted(!isCounted());
    status.textContent = isCounted() ? 'Your visits are counted again.' : 'Your visits are no longer counted in this browser.';
  } catch {
    status.textContent = 'This browser blocks storage, so the choice could not be saved.';
  }
  label();
});

label();
button.hidden = false;
