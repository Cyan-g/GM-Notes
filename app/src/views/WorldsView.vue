<script setup lang="ts">
// The worlds as a page (#/worlds, the phone's; a computer has them under the world's name in the top bar): Home, the
// worlds on this phone, and adding one by what it is (WorldList.vue lays them out for a phone).
import InTopBar from '../components/ui/InTopBar.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import WorldList from '../components/layout/WorldList.vue'
import { db } from '../data/store'
</script>

<template>
  <div class="worlds-page">
    <header class="list-head"><InTopBar><h1><span class="icon"><AppIcon ui="world" /></span>Worlds</h1></InTopBar></header>
    <a class="button dv-home" href="#/"><AppIcon ui="home" /> Home of {{ db().meta.title }}</a>
    <WorldList page />
  </div>
</template>
