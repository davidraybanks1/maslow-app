import s from './Thorns.module.css'

/* The thorn mark: a stem with three thorns, turned 18 degrees. Drawn in the
   colour of the words around it. */
export function ThornMark({ size = 24, className = '' }) {
  return (
    <svg className={`${s.mark} ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" data-thorn-mark="">
      <g transform="rotate(18 12 12)">
        <path d="M11.1 0H12.9V24H11.1Z" />
        <path d="M12.6 2.6 21.6 3.4 12.6 9.4Z" />
        <path d="M11.4 8.6 2.4 9.4 11.4 15.4Z" />
        <path d="M12.6 14.6 21.6 15.4 12.6 21.4Z" />
      </g>
    </svg>
  )
}

/* The one new button (phase 52b): a box, 39px tall, a 1.5px outline, square
   corners, the mark and "thorn". It is a switch between writing about your
   day and writing a thorn: pressed, it is filled in.
   Only ever drawn for an account that has thorns switched on. */
export default function ThornBox({ on = false, onClick, className = '' }) {
  return (
    <button type="button" className={`${s.box} ${on ? s.boxOn : ''} ${className}`} aria-pressed={on} onClick={onClick} data-thorn-box="">
      <ThornMark size={20} />
      <span>thorn</span>
    </button>
  )
}
