// ** React Imports
import { RefObject, useEffect, useRef, useState } from 'react'

// ** MUI Imports
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'

// ** Icon Imports
import Icon from 'src/@core/components/icon'

interface Props {
  /** The box around the scrolling menu; its first child is the part that scrolls. */
  wrapperRef: RefObject<HTMLElement>

  /** True on small screens, where the menu scrolls in a different element. */
  hidden: boolean
}

// Arrows that move the side menu when it is longer than the screen. With Reports
// open the last entries sit below the edge and nothing showed they were there
// (client request, 16 Dec 2026).
const FRAMES = 15

const MenuScrollArrows = ({ wrapperRef, hidden }: Props) => {
  const animation = useRef(0)
  const [more, setMore] = useState({ above: false, below: false })

  const scroller = () => wrapperRef.current?.firstElementChild as HTMLElement | null | undefined

  useEffect(() => {
    const element = scroller()
    if (!element) return

    // Not scrollHeight: after a group closes, PerfectScrollbar's own track keeps its
    // old height inside the menu and makes it look longer than it is.
    const content = Array.from(element.children).filter(
      child => !child.className.includes('ps__rail')
    ) as HTMLElement[]

    const update = () => {
      const contentHeight = Math.max(0, ...content.map(child => child.offsetTop + child.offsetHeight))
      const above = element.scrollTop > 4
      const below = contentHeight - element.clientHeight - element.scrollTop > 4
      setMore(current => (current.above === above && current.below === below ? current : { above, below }))
    }

    // The menu grows when a group such as Reports is opened.
    const observer = new ResizeObserver(update)
    observer.observe(element)
    content.forEach(child => observer.observe(child))
    element.addEventListener('scroll', update, { passive: true })
    update()

    return () => {
      cancelAnimationFrame(animation.current)
      observer.disconnect()
      element.removeEventListener('scroll', update)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden])

  const move = (direction: 1 | -1) => {
    const element = scroller()
    if (!element) return

    // Moved by hand: PerfectScrollbar writes scrollTop on every scroll event, which
    // stops the browser's own smooth scrolling after a few pixels.
    const start = element.scrollTop
    const distance = direction * element.clientHeight * 0.6
    let frame = 0
    const step = () => {
      frame += 1
      element.scrollTop = start + distance * Math.sin((frame / FRAMES) * (Math.PI / 2))
      if (frame < FRAMES) animation.current = requestAnimationFrame(step)
    }
    cancelAnimationFrame(animation.current)
    animation.current = requestAnimationFrame(step)
  }

  const arrow = (direction: 1 | -1) => (
    <Box
      sx={{
        left: 0,
        right: 0,
        zIndex: 3,
        display: 'flex',
        position: 'absolute',
        pointerEvents: 'none',
        justifyContent: 'center',
        [direction === 1 ? 'bottom' : 'top']: 0,
        py: 1,
        background: theme =>
          `linear-gradient(to ${direction === 1 ? 'top' : 'bottom'}, ${theme.palette.background.paper} 60%, transparent)`
      }}
    >
      <ButtonBase
        aria-label={direction === 1 ? 'Show more of the menu' : 'Back up the menu'}
        onClick={() => move(direction)}
        sx={{
          width: 44,
          height: 28,
          borderRadius: 4,
          color: 'common.white',
          pointerEvents: 'auto',
          bgcolor: 'primary.main',
          boxShadow: theme => theme.shadows[3],
          '&:hover': { bgcolor: 'primary.dark' }
        }}
      >
        <Icon icon={direction === 1 ? 'tabler:chevron-down' : 'tabler:chevron-up'} fontSize='1.25rem' />
      </ButtonBase>
    </Box>
  )

  return (
    <>
      {more.above ? arrow(-1) : null}
      {more.below ? arrow(1) : null}
    </>
  )
}

export default MenuScrollArrows
