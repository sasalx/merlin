// TODO: Remove this development-only render failure with the lifecycle fixtures.
import { defineComponent } from "vue";

export const component = defineComponent({
  render() {
    throw new Error("Simulated widget render failure.");
  },
});
