<template>
  <div id="app">
    <h2>Simple Multiplayer Shooter (Vue + TS)</h2>
    <Game />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import Game from "./components/Game.vue";
export default defineComponent({ components: { Game } });
</script>

<style>
#app {
  color: #ddd;
  font-family: Arial, sans-serif;
  padding: 10px;
}
</style>
