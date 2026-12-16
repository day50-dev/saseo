# Saseo's code sandbox: Python and Julia, run with no network, little memory and a time limit
# (server/sandbox.ts starts it). One container is one session; cells go in on stdin as JSON lines.
FROM julia:1.11-bookworm
# python3-seccomp: the Python runner tells the kernel to refuse it starting any program (no shells), first thing.
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip python3-seccomp fonts-dejavu-core \
 && pip3 install --break-system-packages --no-cache-dir numpy scipy sympy matplotlib pandas mpmath networkx scikit-learn statsmodels pillow qutip seaborn \
 && rm -rf /var/lib/apt/lists/*
# PyTorch, its CPU-only build (a few hundred MB, not the GPU one's gigabytes): notebooks found online import it.
RUN pip3 install --break-system-packages --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch
COPY runner.py runner.jl /sandbox/
ENV SASEO_LOCKDOWN=1 MPLBACKEND=Agg MPLCONFIGDIR=/tmp HOME=/tmp JULIA_DEPOT_PATH=/tmp/julia:/usr/local/julia/share/julia PYTHONDONTWRITEBYTECODE=1
USER 65534:65534
WORKDIR /tmp
