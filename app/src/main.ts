import { createApp } from 'vue'
import { Capacitor } from '@capacitor/core'
import App from './App.vue'
import './style.css'
// the decorative styles (Theme → Style): the parts once, then each style
import './styles/base.css'
import './styles/illuminated.css'
import './styles/runecarved.css'
import './styles/wax.css'
import './fonts/fonts.css'
import { startTheme } from './theme'
import { startShell } from './shell'
import { startTouchDrag } from './touchDrag'
import { startConditionSync } from './conditions'
import { startDeviceSync } from './devicesync/devices'
import { startSelectSizing } from './styles/selects'
import { startMarks } from './styles/marks'
import { vFlash } from './flash'
import { vStick } from './stick'
import Ico from './components/Ico.vue'

startShell()
startTouchDrag()
startTheme()
startConditionSync()
startDeviceSync()
startSelectSizing()
startMarks()
if (Capacitor.isNativePlatform()) void import('./android/system').then(m => m.startAndroid())

createApp(App).directive('flash', vFlash).directive('stick', vStick).component('Ico', Ico).mount('#app')
