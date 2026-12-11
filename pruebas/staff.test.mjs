import { igual } from "./ayuda.mjs";
import { resolverJidStaff } from "../plugins/owner/staff.js";

export const pruebas = [
  ["staff: conserva un JID telefónico válido", async () => {
    igual(
      await resolverJidStaff("5215512345678@s.whatsapp.net", {}, "grupo@g.us"),
      "5215512345678@s.whatsapp.net",
      "JID telefónico"
    );
  }],
  ["staff: convierte una mención LID usando el mapa de Baileys", async () => {
    const sock = {
      signalRepository: {
        lidMapping: {
          getPNForLID: async () => "5215512345678@s.whatsapp.net",
        },
      },
    };
    igual(
      await resolverJidStaff("123456789012@lid", sock, "grupo@g.us"),
      "5215512345678@s.whatsapp.net",
      "LID convertido"
    );
  }],
  ["staff: convierte una mención LID usando los participantes del grupo", async () => {
    const sock = {
      groupMetadata: async () => ({
        participants: [{
          id: "123456789012@lid",
          phoneNumber: "5215512345678@s.whatsapp.net",
        }],
      }),
    };
    igual(
      await resolverJidStaff("123456789012@lid", sock, "grupo@g.us"),
      "5215512345678@s.whatsapp.net",
      "PN del participante"
    );
  }],
];
