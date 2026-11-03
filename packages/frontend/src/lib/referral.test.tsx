import { render, screen, waitFor } from "@testing-library/react";
import { useSearchParams } from "next/navigation";

import { validateReferral } from "@/lib/api";

import { clearRefCookie, normalizeRef, useReferralRef } from "./referral";

jest.mock("next/navigation", () => ({ useSearchParams: jest.fn() }));
jest.mock("@/lib/api", () => ({ validateReferral: jest.fn() }));

function Probe() {
  const { ref, isValid } = useReferralRef();
  return <p>{`${String(ref)}|${String(isValid)}`}</p>;
}

const params = (qs: string) =>
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(qs));

describe("normalizeRef", () => {
  it("normaliza para maiúsculas e rejeita formato inválido", () => {
    expect(normalizeRef(" abcd2345 ")).toBe("ABCD2345");
    expect(normalizeRef("ABCD234")).toBeNull();
    expect(normalizeRef("ABCD234O")).toBeNull();
    expect(normalizeRef("<script>")).toBeNull();
    expect(normalizeRef(null)).toBeNull();
  });
});

describe("useReferralRef", () => {
  beforeEach(() => {
    clearRefCookie();
    (validateReferral as jest.Mock).mockResolvedValue(true);
  });
  afterEach(() => jest.resetAllMocks());

  it("lê ?ref=, normaliza, grava cookie e valida", async () => {
    params("ref=abcd2345");
    render(<Probe />);

    expect(await screen.findByText("ABCD2345|true")).toBeInTheDocument();
    expect(document.cookie).toContain("ref=ABCD2345");
    expect(validateReferral).toHaveBeenCalledWith("ABCD2345");
  });

  it("sem ?ref= usa o cookie guardado antes", async () => {
    document.cookie = "ref=WXYZ2345; Path=/";
    params("");
    render(<Probe />);

    expect(await screen.findByText("WXYZ2345|true")).toBeInTheDocument();
  });

  it("ref malformado na URL é ignorado e não chama o servidor", async () => {
    params("ref=bad");
    render(<Probe />);

    await waitFor(() => expect(screen.getByText("null|null")).toBeInTheDocument());
    expect(validateReferral).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("ref=");
  });

  it("código inválido não vira aviso de aplicado", async () => {
    (validateReferral as jest.Mock).mockResolvedValue(false);
    params("ref=ABCD2345");
    render(<Probe />);

    expect(await screen.findByText("ABCD2345|false")).toBeInTheDocument();
  });
});
