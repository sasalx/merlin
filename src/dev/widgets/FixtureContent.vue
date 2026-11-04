<script setup lang="ts">
// TODO: Remove this development-only content with the lifecycle fixtures.
defineProps<{ data: { message: string } }>();
</script>

<template>
  <p>{{ data.message }}</p>
</template>
