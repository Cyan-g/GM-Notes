import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
// the decorative styles (Theme → Style): the parts once, then each style
import './styles/base.css'
import './styles/illuminated.css'
import './styles/runecarved.css'
import './styles/wax.css'
import './fonts/fonts.css'
import { startTheme } from './app/theme'
import { startConditionSync } from './character/conditions'
import { startDeviceSync } from './devicesync/devices'
import { startSelectSizing } from './styles/selects'
import { startMarks } from './styles/marks'
import { vFlash } from './app/flash'
import { vStick } from './app/stick'
import Ico from './components/ui/Ico.vue'

startTheme()
startConditionSync()
startDeviceSync()
startSelectSizing()
startMarks()

createApp(App).directive('flash', vFlash).directive('stick', vStick).component('Ico', Ico).mount('#app')
