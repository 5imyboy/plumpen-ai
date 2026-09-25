#!/bin/bash
# Router-level flags apply to every model, including cache discovered ones.
# Precedence: router CLI > [section] > ini global.
llama-server --models-preset ~/LocalLLM/plumpen-ai/models.ini \
             --models-max 1 \
             --ctx-size 8192 \
             --sleep-idle-seconds 300
