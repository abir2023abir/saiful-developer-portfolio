"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { motion } from "framer-motion";
import type { NavLink } from "./Nav";

/** The home hero's own header: name centred, links in a row underneath it. */
export default function HeroNav({
  links,
  name,
  ready,
}: {
  links: NavLink[];
  name: string;
  ready: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <motion.header
      className="absolute inset-x-0 top-0 z-40 px-6 pt-5 text-white sm:px-10 sm:pt-6"
      initial={{ opacity: 0, y: -20 }}
      animate={ready ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.7, delay: 0.1 }}
    >
      <div className="flex items-center justify-between lg:flex-col lg:justify-center lg:gap-4">
        <Link
          href="/"
          aria-label={`${name}, home`}
          className="font-wordmark whitespace-nowrap text-xl font-bold uppercase leading-none tracking-[-0.01em] lg:text-[1.9rem]"
        >
          {name}
        </Link>

        <nav
          aria-label="Main"
          className="hidden items-center gap-10 text-[0.8rem] uppercase tracking-[0.04em] lg:flex"
        >
          {links.map((link, i) => (
            <Fragment key={link.label}>
              {i > 0 && (
                <span aria-hidden className="h-1.5 w-1.5 bg-white/80" />
              )}
              <Link
                href={link.href}
                aria-current={link.href === "/" ? "page" : undefined}
                className={`group relative py-1 transition-colors hover:text-white ${
                  link.href === "/" ? "font-bold" : "font-medium text-white/80"
                }`}
              >
                {link.label}
                {link.count && (
                  <sup className="ml-1 text-[0.7em] text-white/60">
                    {link.count}
                  </sup>
                )}
                <span className="absolute bottom-0 left-0 h-px w-0 bg-white transition-all duration-300 group-hover:w-full" />
              </Link>
            </Fragment>
          ))}
        </nav>

        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="-mr-2 flex h-11 w-11 flex-col items-center justify-center gap-[6px] lg:hidden"
        >
          <span
            className={`block h-[2px] w-7 bg-white transition-transform ${open ? "translate-y-[4px] rotate-45" : ""}`}
          />
          <span
            className={`block h-[2px] w-7 bg-white transition-transform ${open ? "-translate-y-[4px] -rotate-45" : ""}`}
          />
        </button>
      </div>

      {open && (
        <motion.nav
          aria-label="Main"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 flex flex-col gap-1 border border-white/15 bg-[#120605]/95 p-6 backdrop-blur lg:hidden"
        >
          {links.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              onClick={() => setOpen(false)}
              className="font-hero py-2 text-3xl font-bold uppercase tracking-tight"
            >
              {link.label}
            </Link>
          ))}
        </motion.nav>
      )}
    </motion.header>
  );
}
