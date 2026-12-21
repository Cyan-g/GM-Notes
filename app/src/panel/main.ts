// The TaleSpire panel (panel.html): GM Notes shown read-only inside TaleSpire's Symbiote panel, served by the desktop
// app on this computer (review/2026-12-21 TaleSpire panel plan.md). The same styles, theme and components as the app;
// no device sync, no Android parts. Desktop builds only.
import { createApp } from 'vue'
import PanelApp from './PanelApp.vue'
import '../style.css'
import '../styles/base.css'
import '../styles/illuminated.css'
import '../styles/runecarved.css'
import '../styles/wax.css'
import '../fonts/fonts.css'
import { startTheme } from '../app/theme'
import { startShell } from '../app/shell'
import { startSelectSizing } from '../styles/selects'
import { startMarks } from '../styles/marks'
import { vFlash } from '../app/flash'
import { vStick } from '../app/stick'
import Ico from '../components/ui/Ico.vue'
// TaleSpire's handlers are there before TaleSpire calls them
import './talespireHooks'

startShell()
startTheme()
startSelectSizing()
startMarks()

createApp(PanelApp).directive('flash', vFlash).directive('stick', vStick).component('Ico', Ico).mount('#app')
