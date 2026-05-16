/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/fun_alarm.json`.
 */
export type FunAlarm = {
  "address": "71VhcKWCz2jVoso9iCqFz4QA8HzurH7YhFx9dmtc45qp",
  "metadata": {
    "name": "funAlarm",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Fun Alarm — no-snooze wager program on Solana"
  },
  "instructions": [
    {
      "name": "cancelAlarm",
      "docs": [
        "Cancel an alarm BEFORE it fires. 90% of the wager (+ rent) is refunded",
        "to the user; 10% is forfeited to the prize pool as a soft penalty.",
        "Cannot be called once `alarm_time` has passed."
      ],
      "discriminator": [
        214,
        136,
        175,
        13,
        48,
        204,
        4,
        173
      ],
      "accounts": [
        {
          "name": "alarmEscrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  108,
                  97,
                  114,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "user",
          "writable": true,
          "signer": true,
          "relations": [
            "alarmEscrow"
          ]
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "claimDistribution",
      "docs": [
        "User claims their proportional share for a closed epoch.",
        "share = floor(user.wake_earned * pool_lamports / total_wake_earned)"
      ],
      "discriminator": [
        204,
        156,
        94,
        85,
        2,
        125,
        232,
        180
      ],
      "accounts": [
        {
          "name": "epoch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "distributionPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  116,
                  114,
                  105,
                  98,
                  117,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "userEpochClaim",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  115,
                  101,
                  114,
                  95,
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "epochId",
          "type": "u32"
        }
      ]
    },
    {
      "name": "claimReward",
      "docs": [
        "Called after the user completes the wake challenge. Mints a FLAT WAKE",
        "reward and records per-epoch accounting.",
        "",
        "C-1: the `ClaimReward` context requires `verification_authority` (the",
        "backend attestation key) to co-sign. The on-chain program cannot see",
        "the photo, so it trusts the backend's signature that the challenge was",
        "genuinely completed — the user's signature alone is not sufficient.",
        "",
        "`epoch_id` is passed by the client for the PDA seeds and then verified",
        "against the live Clock-computed epoch — a user can't backdate WAKE."
      ],
      "discriminator": [
        149,
        95,
        181,
        242,
        94,
        90,
        158,
        162
      ],
      "accounts": [
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "wakeMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  97,
                  107,
                  101,
                  95,
                  109,
                  105,
                  110,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "alarmEscrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  108,
                  97,
                  114,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "userStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  115,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "epoch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "userEpochClaim",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  115,
                  101,
                  114,
                  95,
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "userWakeAta",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "user"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "wakeMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "user",
          "writable": true,
          "signer": true,
          "relations": [
            "alarmEscrow",
            "userStats"
          ]
        },
        {
          "name": "verificationAuthority",
          "docs": [
            "C-1: backend attestation authority. The off-chain photo challenge is",
            "verified by the backend, which co-signs this instruction to vouch the",
            "wake-up was genuine. Pinned to `config.verification_pubkey` so the user",
            "alone cannot claim a reward."
          ],
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "rent",
          "address": "SysvarRent111111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "epochId",
          "type": "u32"
        }
      ]
    },
    {
      "name": "closeEpoch",
      "docs": [
        "Closes an epoch and snapshots the prize pool into a distribution pool.",
        "",
        "AUDIT FIX (M1): epochs must be closed strictly in order. `epoch_id` must",
        "equal `prize_pool.next_epoch_to_close`, which is incremented on success.",
        "Without this, closing epochs out of order would let one epoch grab the",
        "whole pool and starve another."
      ],
      "discriminator": [
        13,
        87,
        7,
        133,
        109,
        14,
        83,
        25
      ],
      "accounts": [
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "epoch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "distributionPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  116,
                  114,
                  105,
                  98,
                  117,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "cranker",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "epochId",
          "type": "u32"
        }
      ]
    },
    {
      "name": "depositWager",
      "docs": [
        "User locks SOL in a personal escrow PDA, plus a flat service fee that",
        "goes to the prize pool."
      ],
      "discriminator": [
        234,
        73,
        235,
        136,
        168,
        103,
        239,
        207
      ],
      "accounts": [
        {
          "name": "alarmEscrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  108,
                  97,
                  114,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "userStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  115,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "user"
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "docs": [
            "Receives the flat deposit fee."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "user",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "alarmTime",
          "type": "i64"
        },
        {
          "name": "challengeHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "wagerLamports",
          "type": "u64"
        },
        {
          "name": "windowSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "expireAlarm",
      "docs": [
        "Crankable by anyone once a window has expired. Wager + escrow rent goes",
        "to the prize pool; the cranker receives a small bounty from the pool."
      ],
      "discriminator": [
        159,
        8,
        34,
        54,
        72,
        10,
        70,
        180
      ],
      "accounts": [
        {
          "name": "alarmEscrow",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  108,
                  97,
                  114,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "alarm_escrow.user",
                "account": "alarmEscrow"
              }
            ]
          }
        },
        {
          "name": "userStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  117,
                  115,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "alarm_escrow.user",
                "account": "alarmEscrow"
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "crank",
          "docs": [
            "Anyone can crank — they're `mut` so they can receive the bounty."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "initialize",
      "docs": [
        "One-time setup. `init` on Config means it can never run twice."
      ],
      "discriminator": [
        175,
        175,
        109,
        31,
        13,
        152,
        155,
        237
      ],
      "accounts": [
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "wakeMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  119,
                  97,
                  107,
                  101,
                  95,
                  109,
                  105,
                  110,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "program",
          "docs": [
            "H-1: restricts `initialize` to the program's upgrade authority, so a",
            "stranger cannot front-run deployment and seize `config.authority`."
          ],
          "address": "71VhcKWCz2jVoso9iCqFz4QA8HzurH7YhFx9dmtc45qp"
        },
        {
          "name": "programData"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "rent",
          "address": "SysvarRent111111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "verificationPubkey",
          "type": "pubkey"
        },
        {
          "name": "epochSeconds",
          "type": "u32"
        },
        {
          "name": "claimWindowSeconds",
          "type": "u32"
        }
      ]
    },
    {
      "name": "sweepEpoch",
      "docs": [
        "After the claim window, leftover distribution_pool funds roll back into",
        "the prize pool. Anyone can crank it; the cranker gets a small bounty."
      ],
      "discriminator": [
        187,
        9,
        52,
        111,
        60,
        24,
        52,
        28
      ],
      "accounts": [
        {
          "name": "epoch",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "distributionPool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  105,
                  115,
                  116,
                  114,
                  105,
                  98,
                  117,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "arg",
                "path": "epochId"
              }
            ]
          }
        },
        {
          "name": "prizePool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  105,
                  122,
                  101,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "cranker",
          "docs": [
            "`mut` so the cranker can receive the bounty."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "epochId",
          "type": "u32"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "alarmEscrow",
      "discriminator": [
        180,
        118,
        146,
        132,
        205,
        69,
        181,
        32
      ]
    },
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "distributionPool",
      "discriminator": [
        148,
        80,
        177,
        38,
        240,
        42,
        90,
        237
      ]
    },
    {
      "name": "epoch",
      "discriminator": [
        93,
        83,
        120,
        89,
        151,
        138,
        152,
        108
      ]
    },
    {
      "name": "prizePool",
      "discriminator": [
        51,
        88,
        38,
        85,
        206,
        166,
        162,
        156
      ]
    },
    {
      "name": "userEpochClaim",
      "discriminator": [
        79,
        47,
        252,
        20,
        47,
        247,
        132,
        87
      ]
    },
    {
      "name": "userStats",
      "discriminator": [
        176,
        223,
        136,
        27,
        122,
        79,
        32,
        227
      ]
    }
  ],
  "events": [
    {
      "name": "alarmCancelled",
      "discriminator": [
        246,
        198,
        64,
        197,
        195,
        83,
        204,
        222
      ]
    },
    {
      "name": "alarmClaimed",
      "discriminator": [
        52,
        222,
        9,
        210,
        172,
        186,
        138,
        6
      ]
    },
    {
      "name": "alarmExpired",
      "discriminator": [
        220,
        107,
        125,
        94,
        38,
        13,
        236,
        42
      ]
    },
    {
      "name": "alarmSet",
      "discriminator": [
        135,
        191,
        149,
        207,
        69,
        35,
        159,
        63
      ]
    },
    {
      "name": "distributionClaimed",
      "discriminator": [
        28,
        224,
        98,
        55,
        240,
        215,
        209,
        4
      ]
    },
    {
      "name": "epochClosed",
      "discriminator": [
        21,
        4,
        48,
        56,
        29,
        169,
        77,
        42
      ]
    },
    {
      "name": "epochSwept",
      "discriminator": [
        11,
        16,
        10,
        21,
        155,
        190,
        75,
        56
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "alarmInPast",
      "msg": "Alarm time must be in the future"
    },
    {
      "code": 6001,
      "name": "alarmTooFar",
      "msg": "Alarm cannot be more than 24 hours in the future"
    },
    {
      "code": 6002,
      "name": "wagerTooSmall",
      "msg": "Minimum wager is 0.01 SOL (10_000_000 lamports)"
    },
    {
      "code": 6003,
      "name": "alreadyClaimed",
      "msg": "Reward already claimed"
    },
    {
      "code": 6004,
      "name": "windowExpired",
      "msg": "5-minute window has expired — SOL is forfeited"
    },
    {
      "code": 6005,
      "name": "windowNotExpired",
      "msg": "5-minute window has not expired yet — alarm is still active"
    },
    {
      "code": 6006,
      "name": "alarmAlreadyFired",
      "msg": "Cannot cancel — the alarm has already fired"
    },
    {
      "code": 6007,
      "name": "wrongUser",
      "msg": "Account does not belong to the expected user"
    },
    {
      "code": 6008,
      "name": "unauthorized",
      "msg": "Only the program authority can call this instruction"
    },
    {
      "code": 6009,
      "name": "insufficientFunds",
      "msg": "Insufficient prize pool balance (after reserving rent)"
    },
    {
      "code": 6010,
      "name": "wrongEpoch",
      "msg": "Provided epoch_id does not match the current epoch from Clock"
    },
    {
      "code": 6011,
      "name": "epochOutOfOrder",
      "msg": "Epochs must be closed in order"
    },
    {
      "code": 6012,
      "name": "epochAlreadyClosed",
      "msg": "Epoch has already been closed"
    },
    {
      "code": 6013,
      "name": "epochStillOpen",
      "msg": "Epoch is still open — wait until end_ts has passed"
    },
    {
      "code": 6014,
      "name": "epochNotClosed",
      "msg": "Epoch has not been closed yet — call close_epoch first"
    },
    {
      "code": 6015,
      "name": "claimWindowExpired",
      "msg": "Claim window for this epoch has expired"
    },
    {
      "code": 6016,
      "name": "claimWindowStillOpen",
      "msg": "Claim window is still open — cannot sweep yet"
    },
    {
      "code": 6017,
      "name": "nothingToClaim",
      "msg": "No lamports available to claim for this user/epoch"
    },
    {
      "code": 6018,
      "name": "overflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6019,
      "name": "invalidEpochLength",
      "msg": "epoch_seconds out of allowed range"
    },
    {
      "code": 6020,
      "name": "invalidClaimWindow",
      "msg": "claim_window_seconds out of allowed range"
    },
    {
      "code": 6021,
      "name": "alarmNotFired",
      "msg": "Alarm has not fired yet — cannot claim before alarm_time"
    }
  ],
  "types": [
    {
      "name": "alarmCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "refunded",
            "type": "u64"
          },
          {
            "name": "penalty",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "alarmClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "wakeEarned",
            "type": "u64"
          },
          {
            "name": "streak",
            "type": "u32"
          },
          {
            "name": "epochId",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "alarmEscrow",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "wagerLamports",
            "type": "u64"
          },
          {
            "name": "alarmTime",
            "type": "i64"
          },
          {
            "name": "challengeHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "expiry",
            "type": "i64"
          },
          {
            "name": "claimed",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "alarmExpired",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "wagerLost",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "alarmSet",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "alarmTime",
            "type": "i64"
          },
          {
            "name": "wagerLamports",
            "type": "u64"
          },
          {
            "name": "challengeHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "verificationPubkey",
            "type": "pubkey"
          },
          {
            "name": "wakeMint",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "mintBump",
            "type": "u8"
          },
          {
            "name": "epochStartTs",
            "type": "i64"
          },
          {
            "name": "epochSeconds",
            "type": "u32"
          },
          {
            "name": "claimWindowSeconds",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "distributionClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "wakeEarned",
            "type": "u64"
          },
          {
            "name": "shareLamports",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "distributionPool",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "epoch",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "endTs",
            "type": "i64"
          },
          {
            "name": "totalWakeEarned",
            "type": "u64"
          },
          {
            "name": "poolLamports",
            "type": "u64"
          },
          {
            "name": "amountDistributed",
            "type": "u64"
          },
          {
            "name": "closed",
            "type": "bool"
          },
          {
            "name": "claimDeadlineTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "epochClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "poolLamports",
            "type": "u64"
          },
          {
            "name": "totalWakeEarned",
            "type": "u64"
          },
          {
            "name": "claimDeadlineTs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "epochSwept",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "sweptLamports",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "prizePool",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "totalCollected",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "nextEpochToClose",
            "docs": [
              "AUDIT FIX (M1): the next epoch_id `close_epoch` will accept. Forces",
              "epochs to be closed strictly in sequence."
            ],
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "userEpochClaim",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "epochId",
            "type": "u32"
          },
          {
            "name": "wakeEarned",
            "type": "u64"
          },
          {
            "name": "claimed",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "userStats",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "user",
            "type": "pubkey"
          },
          {
            "name": "streak",
            "type": "u32"
          },
          {
            "name": "totalWakes",
            "type": "u32"
          },
          {
            "name": "totalWagered",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
