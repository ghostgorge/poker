import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import { ready } from './core/coach.js'
createApp(App).mount('#app')
ready() // 提前探测教练是否可用，打开面板时不用等
