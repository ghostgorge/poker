<script setup>
import Dialog from './Dialog.vue'
import { CLOTH, set } from './store.js'
const emit = defineEmits(['close'])
const SP = [[0.6, '慢'], [1, '正常'], [1.8, '快']]
</script>

<template>
  <Dialog label="牌桌设置" @close="emit('close')">
    <div class="settings">
      <h2>牌桌设置</h2>
      <fieldset class="cloths"><legend>桌布</legend><label v-for="(c, k) in CLOTH" :key="k" :class="{ on: set.cloth === k }"><input v-model="set.cloth" type="radio" name="cloth" :value="k" /><i :style="{ background: `radial-gradient(circle at 40% 30%, ${c[1]}, ${c[2]})` }" />{{ c[0] }}</label></fieldset>
      <fieldset class="seg"><legend>花色颜色</legend><label :class="{ on: !set.four }"><input v-model="set.four" type="radio" name="four" :value="false" />传统两色</label><label :class="{ on: set.four }"><input v-model="set.four" type="radio" name="four" :value="true" />四色，更好分辨</label></fieldset>
      <fieldset class="seg"><legend>出牌速度</legend><label v-for="s in SP" :key="s[0]" :class="{ on: set.speed === s[0] }"><input v-model="set.speed" type="radio" name="speed" :value="s[0]" />{{ s[1] }}</label></fieldset>
      <fieldset class="seg"><legend>音效</legend><label :class="{ on: set.sound }"><input v-model="set.sound" type="radio" name="sound" :value="true" />开</label><label :class="{ on: !set.sound }"><input v-model="set.sound" type="radio" name="sound" :value="false" />关</label></fieldset>
      <p class="keys">键盘：左右键移动，空格选牌，回车确认，H 提示，Z 撤销，Esc 关闭。</p>
    </div>
  </Dialog>
</template>
