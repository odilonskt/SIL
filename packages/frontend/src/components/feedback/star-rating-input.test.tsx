import { fireEvent, render, screen } from "@testing-library/react";

import { StarRatingInput } from "./star-rating-input";

describe("StarRatingInput", () => {
  it("tem o grupo Nota com cinco rádios nomeados e o do value marcado", () => {
    render(<StarRatingInput value={3} onChange={jest.fn()} />);

    expect(screen.getByRole("group", { name: "Nota" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "1 estrela" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "2 estrelas" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "3 estrelas" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "4 estrelas" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "5 estrelas" })).not.toBeChecked();
  });

  it("os cinco rádios são nativos e compartilham o mesmo name (setas e Tab vêm do navegador)", () => {
    render(<StarRatingInput value={3} onChange={jest.fn()} />);

    const radios = screen.getAllByRole("radio");
    radios.forEach((radio) => expect(radio.tagName).toBe("INPUT"));
    const names = new Set(radios.map((radio) => radio.getAttribute("name")));
    expect(names.size).toBe(1);
    expect(names.has(null)).toBe(false);
  });

  it("escolher outra nota chama onChange com ela", () => {
    const onChange = jest.fn();
    render(<StarRatingInput value={3} onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "4 estrelas" }));

    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("o rótulo mostra o anel de foco (token ring) quando o rádio tem foco visível", () => {
    render(<StarRatingInput value={3} onChange={jest.fn()} />);

    const label = screen.getByRole("radio", { name: "3 estrelas" }).closest("label");
    expect(label).toHaveClass("has-[:focus-visible]:ring-2", "has-[:focus-visible]:ring-ring");
  });

  it("com disabled todos os rádios ficam desabilitados e nada muda", () => {
    const onChange = jest.fn();
    render(<StarRatingInput value={3} onChange={onChange} disabled />);

    const radios = screen.getAllByRole("radio");
    radios.forEach((radio) => expect(radio).toBeDisabled());
    fireEvent.click(radios[4]);
    expect(onChange).not.toHaveBeenCalled();
  });
});
