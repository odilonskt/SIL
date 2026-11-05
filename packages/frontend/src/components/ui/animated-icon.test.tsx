import { render } from "@testing-library/react";
import { Bell } from "lucide-react";

import { useMotionPreferences } from "@/lib/motion";

import { AnimatedIcon } from "./animated-icon";

jest.mock("@/lib/motion", () => ({
  ...jest.requireActual<object>("@/lib/motion"),
  useMotionPreferences: jest.fn(),
}));
const mockPrefs = useMotionPreferences as jest.Mock;

describe("AnimatedIcon", () => {
  it("movimento normal: aplica hover animado", () => {
    mockPrefs.mockReturnValue({ prefersReducedMotion: false });
    const { container } = render(<AnimatedIcon icon={Bell} />);
    expect(container.firstElementChild).toHaveAttribute("data-animated", "true");
  });

  it("reduced-motion: sem animação", () => {
    mockPrefs.mockReturnValue({ prefersReducedMotion: true });
    const { container } = render(<AnimatedIcon icon={Bell} />);
    expect(container.firstElementChild).toHaveAttribute("data-animated", "false");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("sem rótulo: aria-hidden", () => {
    mockPrefs.mockReturnValue({ prefersReducedMotion: false });
    const { container } = render(<AnimatedIcon icon={Bell} />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("com rótulo: role=img e aria-label", () => {
    mockPrefs.mockReturnValue({ prefersReducedMotion: false });
    const { getByRole } = render(<AnimatedIcon icon={Bell} label="Alertas" />);
    expect(getByRole("img", { name: "Alertas" })).toBeInTheDocument();
  });
});
