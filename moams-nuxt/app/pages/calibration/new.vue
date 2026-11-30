<script setup lang="ts">
const route = useRoute()
await navigateTo({
  path: '/calibration',
  query: {
    ...route.query,
    new: '1'
  }
}, { replace: true })
</script>
