<script setup lang="ts">
// The worlds as a page (#/worlds, from ⚙ → Your worlds): back to the board, the worlds on this computer or phone, and
// adding or joining one (WorldList.vue).
import InTopBar from '../components/ui/InTopBar.vue'
import AppIcon from '../components/ui/AppIcon.vue'
import WorldList from '../components/layout/WorldList.vue'
import { db } from '../data/store'
</script>

<template>
  <div class="worlds-page">
    <header class="list-head"><InTopBar><h1><span class="icon"><AppIcon ui="world" /></span>Worlds</h1></InTopBar></header>
    <a class="button dv-home" href="#/"><AppIcon ui="home" /> Board of {{ db().meta.title }}</a>
    <WorldList page />
  </div>
</template>
